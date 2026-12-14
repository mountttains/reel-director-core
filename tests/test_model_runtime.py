import json
import socket
from pathlib import Path

import httpx
import pytest

from app.main import create_app
from app.services.provider import (
    ProviderCallError,
    ProviderConfig,
    download_output,
)
from app.services.outbound_url import UnsafeOutboundUrl, validate_outbound_url
from tests.test_app import ApiClient


def vision_app(tmp_path: Path, response: httpx.Response):
    transport = httpx.MockTransport(lambda _request: response)
    app = create_app(tmp_path)
    app.state.vision_http_transport = transport
    return ApiClient(app)


def configure_vision(monkeypatch) -> None:
    monkeypatch.setenv("REEL_DIRECTOR_VISION_PROVIDER", "contract-vision")
    monkeypatch.setenv(
        "REEL_DIRECTOR_VISION_ENDPOINT",
        "https://vision.test/v1/chat/completions",
    )
    monkeypatch.setenv("REEL_DIRECTOR_VISION_API_KEY", "vision-secret")
    monkeypatch.setenv("REEL_DIRECTOR_VISION_MODEL", "vision-model-1")


def upload_asset(client: ApiClient) -> dict:
    response = client.post(
        "/api/assets",
        files={"file": ("product.png", b"\x89PNG\r\n\x1a\nproduct", "image/png")},
        data={"display_name": "产品正面", "role": "product"},
    )
    assert response.status_code == 201
    return response.json()


def test_vision_model_run_ledger_records_real_input_and_usage(
    tmp_path: Path,
    monkeypatch,
) -> None:
    configure_vision(monkeypatch)
    payload = {
        "model": "vision-model-2026-12",
        "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
        "choices": [
            {
                "message": {
                    "content": json.dumps(
                        {
                            "summary": "透明瓶身与银色瓶盖。",
                            "identity_attributes": ["产品主体"],
                            "appearance_attributes": ["透明瓶身"],
                            "scene_attributes": ["浅色台面"],
                            "style_attributes": ["自然光"],
                            "must_preserve": ["瓶身轮廓"],
                            "excluded_features": [],
                        },
                        ensure_ascii=False,
                    )
                }
            }
        ],
    }
    client = vision_app(tmp_path, httpx.Response(200, json=payload))
    asset = upload_asset(client)

    response = client.post(f"/api/assets/{asset['id']}/analyses/auto")
    assert response.status_code == 201, response.text
    analysis = response.json()
    assert analysis["model_run_id"]
    assert analysis["prompt_version"] == "vision-condition.v1"
    assert analysis["analysis"]["input_sha256"] == analysis["input_sha256"]

    runs = client.get(
        f"/api/model-runs?asset_id={asset['id']}&run_type=vision_analysis"
    ).json()
    assert len(runs) == 1
    run = runs[0]
    assert run["status"] == "succeeded"
    assert run["analysis_id"] == analysis["id"]
    assert run["model_version"] == "vision-model-2026-12"
    assert run["input_sha256"] == analysis["input_sha256"]
    assert run["usage"]["total_tokens"] == 20
    assert run["latency_ms"] >= 0
    assert "vision-secret" not in json.dumps(run)
    assert "base64" not in json.dumps(run)


def test_vision_model_run_ledger_keeps_failed_call(
    tmp_path: Path,
    monkeypatch,
) -> None:
    configure_vision(monkeypatch)
    client = vision_app(
        tmp_path,
        httpx.Response(500, json={"message": "provider unavailable"}),
    )
    asset = upload_asset(client)

    response = client.post(f"/api/assets/{asset['id']}/analyses/auto")
    assert response.status_code == 502
    runs = client.get("/api/model-runs?run_type=vision_analysis").json()
    assert len(runs) == 1
    assert runs[0]["status"] == "failed"
    assert runs[0]["error_code"] == "vision_request_failed"
    assert runs[0]["completed_at"]


def test_output_download_rejects_private_hosts_and_redirects() -> None:
    config = ProviderConfig(
        name="contract",
        endpoint="https://provider.test/videos",
        api_key="secret",
        model="video",
    )
    called = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal called
        called += 1
        return httpx.Response(
            302,
            headers={"location": "http://169.254.169.254/latest/meta-data"},
        )

    transport = httpx.MockTransport(handler)
    try:
        download_output(
            config,
            "https://provider.test/output.mp4",
            transport=transport,
        )
    except ProviderCallError as exc:
        assert exc.code == "provider_unsafe_output"
    else:
        raise AssertionError("unsafe redirect must be rejected")
    assert called == 1

    try:
        download_output(
            config,
            "http://127.0.0.1/output.mp4",
            transport=transport,
        )
    except ProviderCallError as exc:
        assert exc.code == "provider_unsafe_output"
    else:
        raise AssertionError("loopback output must be rejected")
    assert called == 1


def test_output_url_rejects_domain_resolving_to_private_ip(monkeypatch) -> None:
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *_args, **_kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.8", 443))
        ],
    )
    with pytest.raises(UnsafeOutboundUrl, match="私网"):
        validate_outbound_url("https://cdn.provider.test/output.mp4")
