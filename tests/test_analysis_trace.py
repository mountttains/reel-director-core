import json
from pathlib import Path

import httpx

from app.main import create_app
from tests.test_app import ApiClient, project_payload


def upload_reference(client: ApiClient) -> dict:
    response = client.post(
        "/api/assets",
        files={"file": ("product.png", b"\x89PNG\r\n\x1a\nproduct", "image/png")},
        data={"display_name": "产品正面", "role": "product"},
    )
    assert response.status_code == 201
    return response.json()


def create_linked_project(client: ApiClient) -> tuple[dict, dict, dict]:
    project = client.post("/api/projects", json=project_payload()).json()
    asset = upload_reference(client)
    linked = client.post(
        f"/api/projects/{project['id']}/assets",
        json={"asset_id": asset["id"], "role": "product", "is_locked": True},
    )
    assert linked.status_code == 201
    return project, asset, linked.json()


def test_visual_analysis_is_versioned_and_propagated_to_project(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project, asset, link = create_linked_project(client)

    first = client.post(
        f"/api/assets/{asset['id']}/analyses",
        json={
            "status": "confirmed",
            "summary": "透明磨砂瓶身与银色瓶盖。",
            "identity_attributes": ["产品主体"],
            "appearance_attributes": ["透明磨砂瓶身", "银色瓶盖"],
            "scene_attributes": ["浅色台面"],
            "style_attributes": ["自然光", "低饱和"],
            "must_preserve": ["瓶盖颜色", "瓶身轮廓"],
            "excluded_features": ["增加品牌字样"],
        },
    )
    assert first.status_code == 201, first.text
    assert first.json()["version"] == 1
    assert first.json()["source"] == "manual"

    second = client.post(
        f"/api/assets/{asset['id']}/analyses",
        json={
            "status": "draft",
            "summary": "第二版视觉草稿。",
            "appearance_attributes": ["瓶身比例"],
        },
    )
    assert second.status_code == 201
    assert second.json()["version"] == 2

    history = client.get(f"/api/assets/{asset['id']}/analyses").json()
    assert [item["version"] for item in history] == [2, 1]
    assert history[0]["analysis"]["summary"] == "第二版视觉草稿。"

    detail = client.get(f"/api/assets/{asset['id']}").json()
    assert detail["analysis_status"] == "draft"
    assert detail["analysis"]["version"] == 2

    project_detail = client.get(f"/api/projects/{project['id']}").json()
    project_asset = project_detail["assets"][0]
    assert project_asset["id"] == asset["id"]
    assert project_asset["link_id"] == link["link_id"]
    assert project_asset["analysis"]["version"] == 2

    plan = client.post(f"/api/projects/{project['id']}/plan").json()
    assert "第二版视觉草稿" in plan["plan"]["shots"][0]["prompt"]
    assert "视觉条件v2（待确认）" in plan["plan"]["shots"][0]["prompt"]
    assert plan["plan"]["project_assets"][0]["analysis_version"] == 2


def test_project_trace_links_conditions_assets_shots_and_evaluation(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    project, asset, link = create_linked_project(client)
    client.post(
        f"/api/assets/{asset['id']}/analyses",
        json={
            "status": "confirmed",
            "summary": "商品正面外观已确认。",
            "appearance_attributes": ["透明瓶身"],
            "must_preserve": ["瓶身轮廓"],
        },
    )
    plan_row = client.post(f"/api/projects/{project['id']}/plan").json()
    assert client.post(f"/api/projects/{project['id']}/evaluate").status_code == 201

    trace = client.get(f"/api/projects/{project['id']}/trace")
    assert trace.status_code == 200, trace.text
    body = trace.json()
    assert body["project"]["id"] == project["id"]
    assert body["project"]["conditions"]["product_name"] == "轻雾香氛"
    assert body["plan"]["id"] == plan_row["id"]
    assert body["plan"]["version"] == 1
    assert "商品正面外观已确认" in body["plan"]["prompt"]
    assert body["shots"]
    assert all(asset["id"] in shot["asset_ids"] for shot in body["shots"])
    assert body["assets"][0]["link_id"] == link["link_id"]
    assert body["assets"][0]["analysis"]["status"] == "confirmed"
    assert body["evaluation"]["plan_id"] == plan_row["id"]
    assert len(body["trace_sha256"]) == 64
    assert body["integrity"]["status"] in {"review", "complete"}


def test_vision_provider_contract_stores_draft_without_fake_confirmation(
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setenv("REEL_DIRECTOR_VISION_PROVIDER", "contract-vision")
    monkeypatch.setenv(
        "REEL_DIRECTOR_VISION_ENDPOINT",
        "https://vision.test/v1/chat/completions",
    )
    monkeypatch.setenv("REEL_DIRECTOR_VISION_API_KEY", "vision-secret")
    monkeypatch.setenv("REEL_DIRECTOR_VISION_MODEL", "vision-model-1")
    submitted: dict = {}

    def provider(request: httpx.Request) -> httpx.Response:
        submitted.update(json.loads(request.content))
        assert request.headers["authorization"] == "Bearer vision-secret"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "summary": "画面包含透明瓶身和银色瓶盖。",
                                    "identity_attributes": ["产品主体"],
                                    "appearance_attributes": ["透明瓶身", "银色瓶盖"],
                                    "scene_attributes": ["浅色背景"],
                                    "style_attributes": ["自然光"],
                                    "must_preserve": ["瓶身轮廓"],
                                    "excluded_features": [],
                                },
                                ensure_ascii=False,
                            )
                        }
                    }
                ]
            },
        )

    app = create_app(tmp_path)
    app.state.vision_http_transport = httpx.MockTransport(provider)
    client = ApiClient(app)
    asset = upload_reference(client)
    response = client.post(f"/api/assets/{asset['id']}/analyses/auto")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["source"] == "vision"
    assert body["model"] == "vision-model-1"
    assert body["analysis"]["status"] == "draft"
    assert "vision-secret" not in json.dumps(body)
    assert submitted["model"] == "vision-model-1"
    user_content = submitted["messages"][1]["content"]
    assert any(
        part.get("image_url", {}).get("url", "").startswith("data:image/png;base64,")
        for part in user_content
    )


def test_visual_provider_unconfigured_returns_error_without_analysis(
    tmp_path: Path,
    monkeypatch,
) -> None:
    for name in (
        "REEL_DIRECTOR_VISION_ENDPOINT",
        "REEL_DIRECTOR_VISION_API_KEY",
        "REEL_DIRECTOR_VISION_MODEL",
    ):
        monkeypatch.delenv(name, raising=False)
    client = ApiClient(create_app(tmp_path))
    asset = upload_reference(client)
    response = client.post(f"/api/assets/{asset['id']}/analyses/auto")
    assert response.status_code == 409
    assert "视觉理解 Provider 未配置" in response.json()["detail"]
    assert client.get(f"/api/assets/{asset['id']}/analyses").json() == []


def test_workbench_pages_expose_visual_review_trace_and_consistency_report(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text
    for element_id in (
        "open-trace",
        "trace-drawer",
        "trace-body",
        "review-open-trace",
        "legacy-evaluate-plan",
    ):
        assert f'id="{element_id}"' in html
    for label in (
        "视觉条件核验",
        "AI 识别",
        "证据链",
        "生成后视觉相似度",
        "商品外观",
        "人物身份",
        "参考匹配",
    ):
        assert label in html or label in script
