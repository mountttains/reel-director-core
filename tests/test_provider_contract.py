import json
from pathlib import Path

import httpx

from app.main import create_app
from app.services.provider import (
    SUPPORTED_STATUSES,
    get_provider_status,
    normalize_status,
)
from tests.test_app import ApiClient, project_payload


def configure_provider(monkeypatch) -> None:
    monkeypatch.setenv("REEL_DIRECTOR_VIDEO_PROVIDER", "contract-provider")
    monkeypatch.setenv("REEL_DIRECTOR_VIDEO_ENDPOINT", "https://provider.test/videos")
    monkeypatch.setenv("REEL_DIRECTOR_VIDEO_API_KEY", "server-only-secret")
    monkeypatch.setenv("REEL_DIRECTOR_VIDEO_MODEL", "contract-video")


def test_provider_configuration_and_status_aliases(monkeypatch) -> None:
    for variable in (
        "REEL_DIRECTOR_VIDEO_PROVIDER",
        "REEL_DIRECTOR_VIDEO_ENDPOINT",
        "REEL_DIRECTOR_VIDEO_API_KEY",
        "REEL_DIRECTOR_VIDEO_MODEL",
        "REEL_DIRECTOR_VIDEO_MODEL_VERSION",
    ):
        monkeypatch.delenv(variable, raising=False)
    assert get_provider_status().configured is False
    assert get_provider_status().missing

    configure_provider(monkeypatch)
    status = get_provider_status()
    assert status.configured is True
    assert status.name == "contract-provider"
    assert status.model == "contract-video"
    assert "server-only-secret" not in status.message

    assert SUPPORTED_STATUSES == {
        "pending",
        "queued",
        "running",
        "succeeded",
        "failed",
        "cancelled",
        "expired",
    }
    assert normalize_status("in_progress") == "running"
    assert normalize_status("completed") == "succeeded"
    assert normalize_status("canceled") == "cancelled"
    assert normalize_status("timeout") == "expired"


def test_generation_uses_server_evidence_and_saves_success_output(
    tmp_path: Path,
    monkeypatch,
) -> None:
    configure_provider(monkeypatch)
    submitted: dict = {}

    def provider(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and request.url.path == "/videos":
            submitted.update(json.loads(request.content))
            assert request.headers["authorization"] == "Bearer server-only-secret"
            return httpx.Response(
                200,
                json={
                    "data": {
                        "task_id": "provider-task-42",
                        "status": "queued",
                        "model_version": "contract-video-2026-12",
                    }
                },
            )
        if request.method == "GET" and request.url.path == "/videos/provider-task-42":
            return httpx.Response(
                200,
                json={
                    "data": {
                        "id": "provider-task-42",
                        "status": "completed",
                        "model": "contract-video-2026-12",
                        "output": {
                            "url": "https://provider.test/outputs/provider-task-42.mp4"
                        },
                    }
                },
            )
        if request.method == "GET" and request.url.path == "/outputs/provider-task-42.mp4":
            return httpx.Response(
                200,
                content=b"provider-video-result",
                headers={"content-type": "video/mp4"},
            )
        return httpx.Response(404, json={"message": "not found"})

    app = create_app(tmp_path)
    app.state.provider_http_transport = httpx.MockTransport(provider)
    client = ApiClient(app)
    project = client.post("/api/projects", json=project_payload()).json()
    asset = client.post(
        "/api/assets",
        files={"file": ("bottle.png", b"product", "image/png")},
        data={"display_name": "产品瓶身"},
    ).json()
    client.post(
        f"/api/projects/{project['id']}/assets",
        json={"asset_id": asset["id"], "role": "product", "is_locked": True},
    )
    client.post(
        f"/api/assets/{asset['id']}/analyses",
        json={
            "status": "confirmed",
            "summary": "磨砂透明瓶身与银色瓶盖。",
            "appearance_attributes": ["磨砂透明瓶身", "银色瓶盖"],
            "must_preserve": ["瓶身轮廓"],
        },
    )
    plan_row = client.post(f"/api/projects/{project['id']}/plans").json()
    actual_prompt = plan_row["plan"]["prompt"]

    created = client.post(
        f"/api/projects/{project['id']}/generations",
        json={
            "prompt": "客户端伪造提示词",
            "status": "succeeded",
            "parameters": {"duration_seconds": 99999},
            "provider_task_id": "client-fake-task",
        },
    )
    assert created.status_code == 201, created.text
    task = created.json()
    assert task["status"] == "queued"
    assert task["prompt"] == actual_prompt
    assert task["actual_prompt"] == actual_prompt
    assert task["prompt"] != "客户端伪造提示词"
    assert task["provider_task_id"] == "provider-task-42"
    assert task["model_version"] == "contract-video-2026-12"
    assert task["parameters"]["duration_seconds"] == 16
    assert task["parameters"]["aspect_ratio"] == "9:16"
    assert task["parameters"]["references"][0]["asset_id"] == asset["id"]
    assert task["parameters"]["references"][0]["analysis_status"] == "confirmed"
    assert task["parameters"]["references"][0]["analysis_version"] == 1
    assert "磨砂透明瓶身" in task["parameters"]["references"][0]["analysis"]["summary"]
    assert len(task["parameters"]["evidence_sha256"]) == 64
    assert submitted["prompt"] == actual_prompt
    assert submitted["parameters"] == task["parameters"]
    assert submitted["provider"] == "contract-provider"
    assert submitted["model"] == "contract-video"

    polled = client.get(
        f"/api/projects/{project['id']}/generations/{task['id']}"
    )
    assert polled.status_code == 200
    completed = polled.json()
    assert completed["status"] == "succeeded"
    assert completed["provider_task_id"] == "provider-task-42"
    assert completed["model_version"] == "contract-video-2026-12"
    assert completed["output_url"].startswith("/api/assets/")
    assert completed["output"]["url"].startswith("https://provider.test/")
    assert completed["output"]["sha256"]
    assert completed["provider_response"]["submission"]
    assert completed["provider_response"]["latest"]["data"]["status"] == "completed"

    result_asset = client.get(completed["output_url"].replace("/file", "")).json()
    assert result_asset["source"] == "generated"
    assert result_asset["source_task_id"] == task["id"]
    assert result_asset["roles"] == ["generated_film"]
    assert result_asset["sha256"] == completed["output"]["sha256"]
    project_detail = client.get(f"/api/projects/{project['id']}").json()
    assert project_detail["status"] == "succeeded"
    assert any(
        item["id"] == result_asset["id"] and item["role"] == "generated_film"
        for item in project_detail["assets"]
    )

    duplicate = client.get(
        f"/api/projects/{project['id']}/generations/{task['id']}"
    ).json()
    assert duplicate["output"]["asset_id"] == result_asset["id"]
    assert len(
        [
            item
            for item in client.get("/api/assets?role=generated_film").json()
            if item["source_task_id"] == task["id"]
        ]
    ) == 1


def test_generation_accepts_model_and_output_parameter_selection(
    tmp_path: Path,
    monkeypatch,
) -> None:
    configure_provider(monkeypatch)
    submitted: dict = {}

    def provider(request: httpx.Request) -> httpx.Response:
        if request.method == "POST" and request.url.path == "/videos":
            submitted.update(json.loads(request.content))
            return httpx.Response(
                200,
                json={"data": {"task_id": "selected-model-task", "status": "queued"}},
            )
        return httpx.Response(404, json={"message": "not found"})

    app = create_app(tmp_path)
    app.state.provider_http_transport = httpx.MockTransport(provider)
    client = ApiClient(app)
    project = client.post("/api/projects", json=project_payload()).json()
    client.post(f"/api/projects/{project['id']}/plans")

    response = client.post(
        f"/api/projects/{project['id']}/generations",
        json={
            "model": "wan-3-demo",
            "ratio": "16:9",
            "duration_seconds": 30,
            "resolution": "1080p",
        },
    )
    assert response.status_code == 201, response.text
    task = response.json()
    assert task["model"] == "wan-3-demo"
    assert task["parameters"]["requested_model"] == "wan-3-demo"
    assert task["parameters"]["requested_aspect_ratio"] == "16:9"
    assert task["parameters"]["requested_duration_seconds"] == 30
    assert task["parameters"]["requested_resolution"] == "1080p"
    assert submitted["model"] == "wan-3-demo"
    assert submitted["parameters"] == task["parameters"]


def test_unconfigured_provider_returns_machine_readable_error_code(
    tmp_path: Path,
    monkeypatch,
) -> None:
    for variable in (
        "REEL_DIRECTOR_VIDEO_PROVIDER",
        "REEL_DIRECTOR_VIDEO_ENDPOINT",
        "REEL_DIRECTOR_VIDEO_API_KEY",
        "REEL_DIRECTOR_VIDEO_MODEL",
    ):
        monkeypatch.delenv(variable, raising=False)
    client = ApiClient(create_app(tmp_path))
    assert client.get("/api/health").json()["provider"]["code"] == "provider_not_configured"
    assert client.get("/api/provider").json()["code"] == "provider_not_configured"
    project = client.post("/api/projects", json=project_payload()).json()
    plan_row = client.post(f"/api/projects/{project['id']}/plans").json()
    response = client.post(f"/api/projects/{project['id']}/generations")
    assert response.status_code == 201
    task = response.json()
    assert task["status"] == "failed"
    assert task["error_code"] == "provider_not_configured"
    assert task["error"]["code"] == "provider_not_configured"
    assert task["provider_task_id"] is None
    assert task["output_url"] is None
    assert task["prompt"] == plan_row["plan"]["prompt"]
    assert task["parameters"]["duration_seconds"] == 16
    assert task["provider_response"] == {}
