import asyncio
import sqlite3
from pathlib import Path

import httpx

from app.main import create_app


class ApiClient:
    def __init__(self, app) -> None:
        self.app = app

    def request(self, method: str, path: str, **kwargs) -> httpx.Response:
        async def send() -> httpx.Response:
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://test") as client:
                return await client.request(method, path, **kwargs)

        return asyncio.run(send())

    def get(self, path: str, **kwargs) -> httpx.Response:
        return self.request("GET", path, **kwargs)

    def post(self, path: str, **kwargs) -> httpx.Response:
        return self.request("POST", path, **kwargs)

    def patch(self, path: str, **kwargs) -> httpx.Response:
        return self.request("PATCH", path, **kwargs)

    def delete(self, path: str, **kwargs) -> httpx.Response:
        return self.request("DELETE", path, **kwargs)


def project_payload() -> dict:
    return {
        "title": "夏日香氛短片",
        "product_name": "轻雾香氛",
        "marketing_goal": "新品发布与种草",
        "audience": "22—35 岁城市女性",
        "tone": "清新、克制、现代",
        "primary_selling_point": "轻盈不甜腻，适合通勤与夏日使用",
        "call_to_action": "点击了解更多香调信息",
        "duration_seconds": 16,
        "aspect_ratio": "9:16",
        "platform": "小红书",
        "visual_style": "自然光、通透、商业质感",
        "required_elements": "产品瓶身与夏日自然光",
        "negative_constraints": "不出现未经验证的功效承诺",
    }


def test_end_to_end_flow(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    index = client.get("/", follow_redirects=True)
    assert index.status_code == 200
    assert "ReelDirector" in index.text
    workspace = client.get("/workspace")
    assert workspace.status_code == 200
    assert "ReelDirector" in workspace.text
    assert client.get("/api/health").json()["status"] == "ok"

    created = client.post("/api/projects", json=project_payload())
    assert created.status_code == 201
    project_id = created.json()["id"]

    uploaded = client.post(
        f"/api/projects/{project_id}/assets",
        files={"file": ("reference.png", b"not-a-real-image", "image/png")},
    )
    assert uploaded.status_code == 201
    assert len(uploaded.json()["sha256"]) == 64

    plan = client.post(f"/api/projects/{project_id}/plan")
    assert plan.status_code == 201
    plan_body = plan.json()["plan"]
    assert len(plan_body["shots"]) >= 3
    assert plan_body["conditions"]["product_name"] == "轻雾香氛"
    assert abs(plan_body["shots"][-1]["end_seconds"] - 16) < 0.01

    plan_body["hook"] = "用通勤包里的香气细节建立开场。"
    plan_body["shots"][0]["prompt"] += " 开场第一个画面保持产品瓶身完整。"
    updated_plan = client.patch(f"/api/projects/{project_id}/plan", json=plan_body)
    assert updated_plan.status_code == 200
    assert "通勤包里的香气细节" in updated_plan.json()["plan"]["hook"]

    evaluation = client.post(f"/api/projects/{project_id}/evaluate")
    assert evaluation.status_code == 201
    assert evaluation.json()["score"] >= 80
    assert evaluation.json()["verdict"] in {"ready", "review"}

    generation = client.post(f"/api/projects/{project_id}/generate")
    assert generation.status_code == 201
    assert generation.json()["status"] == "failed"
    assert generation.json()["error_code"] == "provider_not_configured"
    assert generation.json()["provider_task_id"] is None
    assert generation.json()["prompt"] == updated_plan.json()["plan"]["prompt"]


def test_project_validation_and_patch(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    invalid = project_payload()
    invalid["duration_seconds"] = 1
    assert client.post("/api/projects", json=invalid).status_code == 422

    project = client.post("/api/projects", json=project_payload()).json()
    updated = client.patch(f"/api/projects/{project['id']}", json={"tone": "轻快、年轻"})
    assert updated.status_code == 200
    assert updated.json()["tone"] == "轻快、年轻"
    assert client.get("/api/projects").json()[0]["id"] == project["id"]


def test_project_creation_requires_explicit_business_facts(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    invalid = project_payload()
    invalid["product_name"] = "   "
    invalid["audience"] = ""
    response = client.post("/api/projects", json=invalid)
    assert response.status_code == 422
    detail = str(response.json()["detail"])
    assert "产品" in detail
    assert "目标受众" in detail

    missing_platform = project_payload()
    missing_platform["platform"] = ""
    response = client.post("/api/projects", json=missing_platform)
    assert response.status_code == 422
    assert "发布平台" in str(response.json()["detail"])


def test_project_creation_saves_complete_conditions_and_asset_links(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    asset = client.post(
        "/api/assets",
        files={"file": ("bottle.png", b"\x89PNG\r\n\x1a\nproduct", "image/png")},
        data={"display_name": "产品瓶身"},
    ).json()
    payload = project_payload()
    payload["asset_links"] = [
        {
            "asset_id": asset["id"],
            "role": "product",
            "is_locked": True,
            "sort_order": 0,
        }
    ]
    created = client.post("/api/projects", json=payload)
    assert created.status_code == 201
    body = created.json()
    assert body["platform"] == "小红书"
    assert body["condition_status"] == "complete"
    assert body["ready_for_generation"] is True
    assert body["condition_summary"]["facts"]["product_name"] == "轻雾香氛"
    assert body["condition_summary"]["output"]["platform"] == "小红书"
    assert body["condition_summary"]["assets"]["product"][0]["is_locked"] is True
    assert body["assets"][0]["id"] == asset["id"]
    assert body["assets"][0]["role"] == "product"
    assert body["assets"][0]["is_locked"] is True

    loaded = client.get(f"/api/projects/{body['id']}")
    assert loaded.status_code == 200
    assert loaded.json()["condition_summary"]["constraints"]["tone"] == "清新、克制、现代"
    assert loaded.json()["assets"][0]["link_id"]
    conn = sqlite3.connect(tmp_path / "reel_director.sqlite3")
    relation = conn.execute(
        "SELECT asset_id, role, is_locked FROM project_assets WHERE project_id = ?",
        (body["id"],),
    ).fetchone()
    conn.close()
    assert relation == (asset["id"], "product", 1)


def test_invalid_asset_link_rolls_back_project_creation(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    payload = project_payload()
    payload["asset_links"] = [
        {"asset_id": "missing-asset", "role": "scene", "is_locked": False}
    ]
    response = client.post("/api/projects", json=payload)
    assert response.status_code == 422
    assert "missing-asset" in response.json()["detail"]
    assert client.get("/api/projects").json() == []


def test_rejects_unsupported_asset(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()
    text_asset = client.post(
        f"/api/projects/{project['id']}/assets",
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )
    assert text_asset.status_code == 201
    assert text_asset.json()["asset_type"] == "text"

    response = client.post(
        f"/api/projects/{project['id']}/assets",
        files={"file": ("unsafe.exe", b"binary", "application/octet-stream")},
    )
    assert response.status_code == 415
