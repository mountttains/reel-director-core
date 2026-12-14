from copy import deepcopy
from pathlib import Path

from app.main import create_app
from tests.test_app import ApiClient, project_payload


def create_planned_project(client: ApiClient) -> tuple[dict, dict]:
    project = client.post("/api/projects", json=project_payload()).json()
    plan_row = client.post(f"/api/projects/{project['id']}/plan").json()
    return project, plan_row


def test_saving_one_shot_preserves_other_shots_and_invalidates_evaluation(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    project, plan_row = create_planned_project(client)
    assert client.post(f"/api/projects/{project['id']}/evaluate").status_code == 201

    original_shots = deepcopy(plan_row["plan"]["shots"])
    updated_plan = deepcopy(plan_row["plan"])
    updated_plan["shots"][0]["title"] = "只修改首个镜头"
    response = client.patch(
        f"/api/projects/{project['id']}/plan",
        json=updated_plan,
    )
    assert response.status_code == 200

    loaded = client.get(f"/api/projects/{project['id']}").json()
    assert loaded["evaluation"] is None
    assert loaded["plan"]["plan"]["shots"][0]["title"] == "只修改首个镜头"
    assert loaded["plan"]["plan"]["shots"][1:] == original_shots[1:]


def test_evaluation_locates_duration_gap_and_blocks_generation(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project, plan_row = create_planned_project(client)
    broken_plan = deepcopy(plan_row["plan"])
    broken_plan["shots"][1]["start_seconds"] += 1
    broken_plan["shots"][1]["duration_seconds"] -= 1
    assert (
        client.patch(
            f"/api/projects/{project['id']}/plan",
            json=broken_plan,
        ).status_code
        == 200
    )

    evaluation = client.post(f"/api/projects/{project['id']}/evaluate").json()
    assert evaluation["verdict"] == "blocked"
    duration = next(check for check in evaluation["checks"] if check["id"] == "duration")
    assert duration["status"] == "fail"
    assert 2 in duration["shot_indexes"]

    generation = client.post(f"/api/projects/{project['id']}/generate")
    assert generation.status_code == 409
    assert "生成前检查未通过" in generation.json()["detail"]
    assert client.get(f"/api/projects/{project['id']}").json()["latest_task"] is None


def test_unanchored_locked_asset_is_named_in_asset_check(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()
    asset = client.post(
        "/api/assets",
        files={"file": ("person.png", b"person-reference", "image/png")},
        data={"display_name": "主角人物参考"},
    ).json()
    client.post(
        f"/api/projects/{project['id']}/assets",
        json={"asset_id": asset["id"], "role": "person", "is_locked": True},
    )
    plan_row = client.post(f"/api/projects/{project['id']}/plan").json()
    plan = deepcopy(plan_row["plan"])
    for shot in plan["shots"]:
        shot["asset_ids"] = []
    client.patch(f"/api/projects/{project['id']}/plan", json=plan)

    evaluation = client.post(f"/api/projects/{project['id']}/evaluate").json()
    assets = next(check for check in evaluation["checks"] if check["id"] == "assets")
    assert assets["status"] == "fail"
    assert asset["id"] in assets["asset_ids"]
    assert "主角人物参考" in " ".join(assets["evidence"])


def test_condition_and_asset_changes_invalidate_stale_evaluation(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project, _plan_row = create_planned_project(client)
    assert client.post(f"/api/projects/{project['id']}/evaluate").status_code == 201

    updated = client.patch(
        f"/api/projects/{project['id']}",
        json={"tone": "更克制的表达"},
    )
    assert updated.status_code == 200
    assert updated.json()["evaluation"] is None

    assert client.post(f"/api/projects/{project['id']}/evaluate").status_code == 201
    asset = client.post(
        "/api/assets",
        files={"file": ("scene.png", b"scene-reference", "image/png")},
        data={"display_name": "夏日街景参考"},
    ).json()
    linked = client.post(
        f"/api/projects/{project['id']}/assets",
        json={"asset_id": asset["id"], "role": "scene", "is_locked": True},
    )
    assert linked.status_code == 201
    assert client.get(f"/api/projects/{project['id']}").json()["evaluation"] is None
