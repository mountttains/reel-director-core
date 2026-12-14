from pathlib import Path

from app.main import create_app
from tests.test_app import ApiClient


def test_saved_prompt_template_round_trip_and_delete(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    created = client.post(
        "/api/prompt-templates",
        json={
            "title": "通勤香氛卖点模板",
            "content": "生成一条 20 秒 9:16 香氛视频。",
            "summary": "突出轻盈与通勤场景。",
            "tags": ["香氛", "通勤"],
            "source_task_id": "task-1",
        },
    )
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["tags"] == ["香氛", "通勤"]
    assert item["content"].startswith("生成一条")

    listed = client.get("/api/prompt-templates")
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == item["id"]

    assert client.delete(f"/api/prompt-templates/{item['id']}").status_code == 204
    assert client.get("/api/prompt-templates").json() == []


def test_saved_prompt_template_rejects_empty_content(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    response = client.post(
        "/api/prompt-templates",
        json={"title": "空模板", "content": " "},
    )
    assert response.status_code == 422
