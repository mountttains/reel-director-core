from pathlib import Path

from app.main import create_app
from tests.test_app import ApiClient


def test_viral_analysis_template_keeps_source_and_structured_factors(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    source = client.post(
        "/api/assets",
        files={"file": ("viral.mp4", b"reference-video", "video/mp4")},
        data={"display_name": "三秒冲突 Hook"},
    ).json()

    created = client.post(
        "/api/viral-templates",
        json={
            "title": "高温反差 Hook",
            "source_asset_id": source["id"],
            "status": "confirmed",
            "hook": "用体感反差在两秒内建立观看问题。",
            "structure": "冲突 → 场景 → 商品证明 → CTA",
            "rhythm": "2 秒冲突，8 秒证明，5 秒收尾。",
            "visual_proof": "透光、纹理和真实使用动作。",
            "copy_pattern": "问题式前贴，不使用未经验证的功效承诺。",
            "call_to_action": "点击了解更多",
            "keep_items": ["Hook 机制", "商品证明"],
            "change_items": ["人物", "场景", "品牌"],
            "applicable_boundaries": "仅适用于当前品类，不直接复制原视频素材。",
            "reference_asset_ids": [source["id"]],
        },
    )
    assert created.status_code == 201, created.text
    template = created.json()
    assert template["source_asset_id"] == source["id"]
    assert template["template"]["hook"].startswith("用体感反差")
    assert template["template"]["keep_items"] == ["Hook 机制", "商品证明"]

    listed = client.get("/api/viral-templates")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [template["id"]]

    loaded = client.get(f"/api/viral-templates/{template['id']}")
    assert loaded.status_code == 200
    assert loaded.json()["template"]["change_items"] == ["人物", "场景", "品牌"]

    assert client.delete(f"/api/assets/{source['id']}").status_code == 204
    surviving = client.get(f"/api/viral-templates/{template['id']}")
    assert surviving.status_code == 200
    assert surviving.json()["source_asset_id"] is None


def test_viral_template_rejects_unknown_source_asset(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    response = client.post(
        "/api/viral-templates",
        json={
            "title": "无效来源",
            "source_asset_id": "missing",
            "hook": "Hook",
        },
    )
    assert response.status_code == 422
    assert client.get("/api/viral-templates").json() == []
