from copy import deepcopy
from pathlib import Path

from app.main import create_app
from app.services.evaluator import evaluate_plan
from app.services.planner import build_plan
from tests.test_app import ApiClient, project_payload


REQUIRED_CHECK_FIELDS = {
    "id",
    "label",
    "status",
    "severity",
    "detail",
    "evidence",
    "shot_indexes",
    "asset_ids",
}
EXPECTED_CHECKS = (
    ("conditions", "条件完整度"),
    ("narrative", "叙事结构完整性"),
    ("duration", "镜头时长覆盖"),
    ("prompt", "提示词可执行性"),
    ("assets", "资产锚定"),
    ("constraints", "必选信息和禁止项冲突"),
)


def build_evaluator_input() -> tuple[dict, list[dict], dict]:
    project = deepcopy(project_payload())
    plan = build_plan(project, [])
    plan["plan_version"] = 1
    return project, [], plan


def test_rule_evaluation_has_six_explicit_checks_and_reproducible_basis() -> None:
    project, assets, plan = build_evaluator_input()

    first = evaluate_plan(project, assets, plan)
    second = evaluate_plan(project, assets, plan)

    assert first == second
    assert tuple((check["id"], check["label"]) for check in first["checks"]) == EXPECTED_CHECKS
    for check in first["checks"]:
        assert set(check) == REQUIRED_CHECK_FIELDS
        assert check["status"] in {"pass", "warn", "fail"}
        assert check["severity"] in {"info", "warning", "blocking"}
        assert check["detail"]
        assert check["evidence"]

    passed = sum(check["status"] == "pass" for check in first["checks"])
    warnings = sum(check["status"] == "warn" for check in first["checks"])
    assert first["score"] == round(100 * (passed + warnings * 0.5) / len(first["checks"]))
    assert abs(
        sum(item["points"] for item in first["score_breakdown"])
        - first["basis"]["raw_score"]
    ) < 0.001
    assert first["basis"]["check_count"] == 6
    assert first["basis"]["ruleset_version"] == "2.0.0"
    assert len(first["basis"]["input_sha256"]) == 64
    assert first["basis"]["input_sha256"] == second["basis"]["input_sha256"]


def test_every_failed_check_can_be_located_to_a_shot_or_asset() -> None:
    project, _assets, plan = build_evaluator_input()
    project["product_name"] = ""
    project["required_elements"] = "金色瓶盖"
    project["negative_constraints"] = "快速推进"
    plan["hook"] = ""
    plan["shots"][1]["start_seconds"] += 1
    plan["shots"][1]["duration_seconds"] -= 1
    plan["shots"][0]["prompt"] = ""
    plan["shots"][2]["asset_ids"] = ["missing-asset"]
    assets = [
        {
            "id": "locked-person",
            "display_name": "主角人物参考",
            "role": "person",
            "is_locked": True,
        }
    ]

    result = evaluate_plan(project, assets, plan)

    failed = [check for check in result["checks"] if check["status"] == "fail"]
    assert len(failed) == 6
    for check in failed:
        assert check["shot_indexes"] or check["asset_ids"], check
    prompt = next(check for check in failed if check["id"] == "prompt")
    assert prompt["shot_indexes"] == [1]
    asset_check = next(check for check in failed if check["id"] == "assets")
    assert {"locked-person", "missing-asset"} <= set(asset_check["asset_ids"])
    assert 3 in asset_check["shot_indexes"]


def test_post_generation_metrics_are_unavailable_and_persisted(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()
    client.post(f"/api/projects/{project['id']}/plan")

    response = client.post(f"/api/projects/{project['id']}/evaluate")
    assert response.status_code == 201
    post_generation = response.json()["post_generation"]
    assert post_generation["status"] == "unavailable"
    assert set(post_generation["metrics"].values()) == {"unavailable"}
    assert not any(
        isinstance(value, (int, float))
        for value in post_generation["metrics"].values()
    )

    loaded = client.get(f"/api/projects/{project['id']}").json()
    assert loaded["evaluation"]["scores"]["post_generation"] == post_generation


def test_canvas_shows_score_reasons_targets_and_post_generation_placeholders(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text

    for element_id in (
        "canvas-score-value",
        "canvas-verdict",
        "canvas-checks",
        "canvas-post-generation-metrics",
    ):
        assert f'id="{element_id}"' in html
    for label in (
        "条件完整度",
        "叙事结构完整性",
        "镜头时长覆盖",
        "提示词可执行性",
        "资产锚定",
        "必选信息和禁止项冲突",
        "商品外观一致性",
        "人物身份一致性",
    ):
        assert label in html or label in script
    assert "canvas-check-evidence" in script
    assert "input_sha256" in script or "ruleset_version" in script
