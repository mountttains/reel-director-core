from __future__ import annotations

import hashlib
import json
from typing import Any

from fastapi import APIRouter, Request

from app.db import connect, now_iso
from app.routes.projects import project_payload


router = APIRouter(prefix="/api", tags=["traceability"])

CONDITION_FIELDS = (
    "title",
    "product_name",
    "marketing_goal",
    "audience",
    "tone",
    "primary_selling_point",
    "call_to_action",
    "duration_seconds",
    "aspect_ratio",
    "platform",
    "visual_style",
    "required_elements",
    "negative_constraints",
)


def _trace_check(
    check_id: str,
    label: str,
    status: str,
    detail: str,
) -> dict[str, str]:
    return {
        "id": check_id,
        "label": label,
        "status": status,
        "detail": detail,
    }


def _integrity_checks(payload: dict[str, Any]) -> list[dict[str, str]]:
    plan = payload.get("plan")
    task = payload.get("latest_task")
    evaluation = payload.get("evaluation")
    assets = payload.get("assets") or []
    checks: list[dict[str, str]] = []
    if payload.get("condition_status") != "complete":
        checks.append(
            _trace_check(
                "conditions",
                "项目条件",
                "warn",
                "项目条件尚未完整，当前追溯结果不能视为可直接生成的依据。",
            )
        )
    else:
        checks.append(
            _trace_check(
                "conditions",
                "项目条件",
                "pass",
                "营销事实与输出规格完整。",
            )
        )
    if not plan:
        checks.append(
            _trace_check("plan", "镜头方案", "fail", "项目尚未形成结构化分镜方案。")
        )
    else:
        checks.append(
            _trace_check(
                "plan",
                "镜头方案",
                "pass",
                f"已保存方案 v{plan.get('version')}，包含镜头提示词和条件快照。",
            )
        )

    if not assets:
        checks.append(
            _trace_check(
                "asset_analysis",
                "视觉条件",
                "warn",
                "当前项目没有引用参考资产，生成依据仍只包含文字条件。",
            )
        )
    unreviewed = [
        str(asset.get("display_name") or asset.get("filename") or asset.get("id"))
        for asset in assets
        if not asset.get("analysis")
    ]
    draft = [
        str(asset.get("display_name") or asset.get("filename") or asset.get("id"))
        for asset in assets
        if (asset.get("analysis") or {}).get("status") == "draft"
    ]
    if unreviewed:
        checks.append(
            _trace_check(
                "asset_analysis",
                "视觉条件",
                "warn",
                f"仍有 {len(unreviewed)} 个引用资产没有视觉条件记录："
                f"{'、'.join(unreviewed)}。",
            )
        )
    elif draft:
        checks.append(
            _trace_check(
                "asset_analysis",
                "视觉条件",
                "warn",
                f"仍有 {len(draft)} 个视觉条件处于待确认草稿：{'、'.join(draft)}。",
            )
        )
    elif assets:
        checks.append(
            _trace_check(
                "asset_analysis",
                "视觉条件",
                "pass",
                "所有引用资产都有已确认的视觉条件版本。",
            )
        )

    plan_asset_ids = {
        str(asset_id)
        for shot in (plan or {}).get("plan", {}).get("shots", [])
        for asset_id in shot.get("asset_ids") or []
    }
    linked_asset_ids = {str(asset.get("id")) for asset in assets}
    missing_asset_refs = sorted(plan_asset_ids - linked_asset_ids)
    if missing_asset_refs:
        checks.append(
            _trace_check(
                "shot_assets",
                "镜头资产引用",
                "fail",
                f"分镜引用了已解除关联的资产：{'、'.join(missing_asset_refs)}。",
            )
        )
    else:
        checks.append(
            _trace_check(
                "shot_assets",
                "镜头资产引用",
                "pass",
                "所有镜头资产 ID 均可解析到当前项目引用。",
            )
        )

    if task:
        same_plan = not plan or task.get("plan_id") == plan.get("id")
        checks.append(
            _trace_check(
                "generation_plan",
                "生成任务依据",
                "pass" if same_plan else "fail",
                "生成任务引用的方案与当前方案一致。"
                if same_plan
                else "最近生成任务来自旧方案，不能作为当前方案的生成证据。",
            )
        )
    else:
        checks.append(
            _trace_check(
                "generation_plan",
                "生成任务依据",
                "info",
                "当前项目尚未创建视频生成任务。",
            )
        )

    if evaluation:
        same_plan = not plan or evaluation.get("plan_id") == plan.get("id")
        checks.append(
            _trace_check(
                "evaluation_plan",
                "一致性检查依据",
                "pass" if same_plan else "warn",
                "一致性检查对应当前方案。"
                if same_plan
                else "最近一致性检查来自旧方案，需要重新运行。",
            )
        )
    else:
        checks.append(
            _trace_check(
                "evaluation_plan",
                "一致性检查依据",
                "warn",
                "尚未针对当前方案运行一致性检查。",
            )
        )
    return checks


@router.get("/projects/{project_id}/trace")
def project_trace(project_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project = project_payload(conn, project_id)
    plan_row = project.get("plan")
    plan = plan_row.get("plan") if plan_row else None
    assets = [
        {
            "id": asset.get("id"),
            "link_id": asset.get("link_id"),
            "name": asset.get("display_name") or asset.get("filename"),
            "role": asset.get("role"),
            "is_locked": bool(asset.get("is_locked")),
            "sha256": asset.get("sha256"),
            "file_url": asset.get("file_url"),
            "analysis": asset.get("analysis"),
            "analysis_status": asset.get("analysis_status"),
        }
        for asset in project.get("assets") or []
    ]
    assets_by_id = {str(asset["id"]): asset for asset in assets}
    shots = []
    for shot in (plan or {}).get("shots", []):
        asset_ids = [str(asset_id) for asset_id in shot.get("asset_ids") or []]
        shots.append(
            {
                "index": shot.get("index"),
                "title": shot.get("title"),
                "narrative_role": shot.get("narrative_role"),
                "start_seconds": shot.get("start_seconds"),
                "end_seconds": shot.get("end_seconds"),
                "prompt": shot.get("prompt"),
                "asset_ids": asset_ids,
                "assets": [
                    assets_by_id[asset_id]
                    for asset_id in asset_ids
                    if asset_id in assets_by_id
                ],
            }
        )
    task = project.get("latest_task")
    evaluation = project.get("evaluation")
    checks = _integrity_checks(project)
    status = (
        "blocked"
        if any(check["status"] == "fail" for check in checks)
        else "review"
        if any(check["status"] == "warn" for check in checks)
        else "complete"
    )
    trace = {
        "project": {
            "id": project.get("id"),
            "title": project.get("title"),
            "status": project.get("status"),
            "conditions": {
                key: project.get(key)
                for key in CONDITION_FIELDS
            },
            "condition_summary": project.get("condition_summary"),
        },
        "plan": (
            {
                "id": plan_row.get("id"),
                "version": plan_row.get("version"),
                "created_at": plan_row.get("created_at"),
                "prompt": (plan or {}).get("prompt"),
                "condition_snapshot": (plan or {}).get("conditions"),
                "asset_snapshot": (plan or {}).get("project_assets"),
            }
            if plan_row
            else None
        ),
        "assets": assets,
        "shots": shots,
        "generation": (
            {
                "id": task.get("id"),
                "plan_id": task.get("plan_id"),
                "status": task.get("status"),
                "provider": task.get("provider"),
                "model": task.get("model"),
                "model_version": task.get("model_version"),
                "prompt": task.get("actual_prompt"),
                "parameters": task.get("parameters"),
                "provider_task_id": task.get("provider_task_id"),
                "output_url": task.get("output_url"),
            }
            if task
            else None
        ),
        "evaluation": (
            {
                "id": evaluation.get("id"),
                "plan_id": evaluation.get("plan_id"),
                "task_id": evaluation.get("task_id"),
                "created_at": evaluation.get("created_at"),
                "scores": evaluation.get("scores"),
                "checks": evaluation.get("checks"),
            }
            if evaluation
            else None
        ),
        "integrity": {"status": status, "checks": checks},
        "generated_at": now_iso(),
    }
    trace["trace_sha256"] = hashlib.sha256(
        json.dumps(
            {
                "project": trace["project"],
                "plan": trace["plan"],
                "assets": trace["assets"],
                "shots": trace["shots"],
                "generation": trace["generation"],
                "evaluation": trace["evaluation"],
            },
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()
    return trace
