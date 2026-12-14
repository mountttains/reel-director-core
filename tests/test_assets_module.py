from pathlib import Path

from app.main import create_app
from tests.test_app import ApiClient, project_payload


def create_project(client: ApiClient, title: str = "资产模块项目") -> dict:
    payload = project_payload()
    payload["title"] = title
    response = client.post("/api/projects", json=payload)
    assert response.status_code == 201
    return response.json()


def upload_asset(
    client: ApiClient,
    filename: str,
    content: bytes,
    content_type: str,
    display_name: str | None = None,
) -> dict:
    data = {"display_name": display_name} if display_name else None
    response = client.post(
        "/api/assets",
        files={"file": (filename, content, content_type)},
        data=data,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_asset_workspace_contract_contains_required_collections_and_filters(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text
    for label in (
        "全部资产",
        "最近使用",
        "我的收藏",
        "图片",
        "视频",
        "音频",
        "文本",
        "文件",
        "商品",
        "人物",
        "场景",
        "风格参考",
        "参考视频",
        "生成成片",
        "文件信息",
        "媒体信息",
        "资产角色",
        "来源",
        "关联项目",
        "来源生成任务",
        "加入当前项目",
        "锁定为一致性锚点",
        "用于画布",
        "删除资产",
    ):
        assert label in html or label in script
    assert 'id="asset-library-grid"' in html
    assert 'id="asset-detail-drawer"' in html
    assert 'id="asset-search"' in html
    assert "ffprobe 无法解析该文件" in script
    assert "系统不会补写宽高、时长或编码" in script
    openapi = client.get("/openapi.json").json()
    assert (
        "/api/projects/{project_id}/generations/{task_id}/assets"
        in openapi["paths"]
    )


def test_asset_library_supports_all_types_and_unverified_media_facts(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    cases = [
        ("still.png", b"\x89PNG\r\n\x1a\nstill", "image/png", "image"),
        ("clip.mp4", b"not-a-real-video", "video/mp4", "video"),
        ("voice.mp3", b"ID3not-a-real-audio", "audio/mpeg", "audio"),
        ("notes.txt", "文本素材".encode(), "text/plain", "text"),
        ("brief.pdf", b"%PDF-1.7", "application/pdf", "file"),
    ]
    uploaded = [
        upload_asset(client, filename, content, content_type, filename)
        for filename, content, content_type, _ in cases
    ]

    assert [asset["asset_type"] for asset in uploaded] == [
        expected for _, _, _, expected in cases
    ]
    for asset in uploaded:
        assert len(asset["sha256"]) == 64
        assert asset["file_url"].endswith("/file")
        if asset["media"].get("status") == "unavailable":
            assert "width" not in asset["media"]
            assert "height" not in asset["media"]
            assert "duration_seconds" not in asset["media"]

    for asset_type in ("image", "video", "audio", "text", "file"):
        response = client.get(f"/api/assets?asset_type={asset_type}")
        assert response.status_code == 200
        assert [item["asset_type"] for item in response.json()] == [asset_type]

    unsupported = client.post(
        "/api/assets",
        files={"file": ("payload.bin", b"x", "application/octet-stream")},
    )
    assert unsupported.status_code == 415


def test_asset_views_roles_favorites_and_recent_usage(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    first = create_project(client, "项目一")
    second = create_project(client, "项目二")
    product = upload_asset(
        client,
        "product.png",
        b"\x89PNG\r\n\x1a\nproduct",
        "image/png",
        "商品正面",
    )
    unused = upload_asset(
        client,
        "unused.png",
        b"\x89PNG\r\n\x1a\nunused",
        "image/png",
        "未使用素材",
    )

    linked = client.post(
        f"/api/projects/{first['id']}/assets",
        json={"asset_id": product["id"], "role": "product", "is_locked": True},
    )
    assert linked.status_code == 201
    reused = client.post(
        f"/api/projects/{second['id']}/assets",
        json={"asset_id": product["id"], "role": "style_reference"},
    )
    assert reused.status_code == 201
    assert reused.json()["role"] == "style"

    recent = client.get("/api/assets?view=recent")
    assert recent.status_code == 200
    assert [item["id"] for item in recent.json()] == [product["id"]]
    assert unused["id"] not in {item["id"] for item in recent.json()}

    by_role = client.get("/api/assets?role=product")
    assert by_role.status_code == 200
    assert by_role.json()[0]["roles"] == ["product", "style"]
    assert by_role.json()[0]["project_count"] == 2

    favorite = client.patch(
        f"/api/assets/{unused['id']}",
        json={"is_favorite": True},
    )
    assert favorite.status_code == 200
    favorites = client.get("/api/assets?view=favorites").json()
    assert [item["id"] for item in favorites] == [unused["id"]]

    detail = client.get(f"/api/assets/{product['id']}").json()
    assert {project["project_id"] for project in detail["projects"]} == {
        first["id"],
        second["id"],
    }
    assert {role["role"] for role in detail["projects"]} == {"product", "style"}


def test_generated_result_upload_requires_successful_provider_task(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    project = create_project(client)
    assert client.post(f"/api/projects/{project['id']}/plan").status_code == 201
    task = client.post(f"/api/projects/{project['id']}/generations")
    assert task.status_code == 201
    task_id = task.json()["id"]

    generated = client.post(
        f"/api/projects/{project['id']}/generations/{task_id}/assets",
        files={"file": ("result.mp4", b"generated-result-bytes", "video/mp4")},
        data={"display_name": "生成成片 v1"},
    )
    assert generated.status_code == 409
    assert "Provider 返回成功" in generated.json()["detail"]
    assert client.get("/api/assets").json() == []
    assert not any((tmp_path / "uploads").iterdir())


def test_generated_result_rejects_unknown_task_without_leaving_a_file(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    project = create_project(client)
    response = client.post(
        f"/api/projects/{project['id']}/generations/missing-task/assets",
        files={"file": ("result.mp4", b"bytes", "video/mp4")},
    )
    assert response.status_code == 404
    assert client.get("/api/assets").json() == []
    assert not any((tmp_path / "uploads").iterdir())
