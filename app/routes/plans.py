from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.db import connect, now_iso, row_dict
from app.routes.projects import project_payload
from app.schemas.plan import PlanUpdate
from app.services.conditions import missing_conditions
from app.services.planner import build_plan


router = APIRouter(prefix="/api", tags=["plans"])


@router.post("/projects/{project_id}/plans", status_code=201)
@router.post("/projects/{project_id}/plan", status_code=201)
def create_plan(project_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project = project_payload(conn, project_id)
        missing = missing_conditions(project)
        if missing:
            labels = "、".join(item["label"] for item in missing)
            raise HTTPException(409, f"请先补全创作条件：{labels}")
        version = int(
            conn.execute(
                "SELECT COALESCE(MAX(version), 0) + 1 FROM plans WHERE project_id = ?",
                (project_id,),
            ).fetchone()[0]
        )
        plan = build_plan(project, project["assets"])
        plan["project_assets"] = [
            {
                "link_id": asset["link_id"],
                "asset_id": asset["id"],
                "role": asset["role"],
                "is_locked": asset["is_locked"],
                "display_name": asset.get("display_name") or asset.get("filename"),
                "sha256": asset.get("sha256"),
                "analysis_status": asset.get("analysis_status"),
                "analysis_version": (asset.get("analysis") or {}).get("version"),
                "analysis_sha256": (asset.get("analysis") or {}).get("input_sha256"),
                "analysis_summary": (asset.get("analysis") or {}).get("summary"),
            }
            for asset in project["assets"]
        ]
        plan["plan_version"] = version
        plan_id = uuid.uuid4().hex
        created = now_iso()
        conn.execute(
            "INSERT INTO plans VALUES (?, ?, ?, ?, ?)",
            (
                plan_id,
                project_id,
                version,
                json.dumps(plan, ensure_ascii=False),
                created,
            ),
        )
        conn.execute(
            "UPDATE projects SET status = 'planned', updated_at = ? WHERE id = ?",
            (created, project_id),
        )
        conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
        return {
            "id": plan_id,
            "project_id": project_id,
            "version": version,
            "plan": plan,
            "created_at": created,
        }


def _update_plan(
    conn,
    project_id: str,
    plan_row: dict[str, Any],
    body: PlanUpdate,
) -> dict[str, Any]:
    plan = dict(plan_row["plan"])
    plan.update(body.model_dump())
    plan["prompt"] = "\n".join(
        f"镜头{shot.index}（{shot.start_seconds:.1f}-{shot.end_seconds:.1f}s）：{shot.prompt}"
        for shot in body.shots
    )
    conn.execute(
        "UPDATE plans SET plan_json = ? WHERE id = ?",
        (json.dumps(plan, ensure_ascii=False), plan_row["id"]),
    )
    conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
    conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now_iso(), project_id))
    return {**plan_row, "plan": plan}


@router.patch("/projects/{project_id}/plans/{plan_id}")
def update_plan_version(
    project_id: str,
    plan_id: str,
    body: PlanUpdate,
    request: Request,
) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project_payload(conn, project_id)
        plan_row = conn.execute(
            "SELECT * FROM plans WHERE id = ? AND project_id = ?",
            (plan_id, project_id),
        ).fetchone()
        if not plan_row:
            raise HTTPException(404, "叙事方案不存在")
        return _update_plan(conn, project_id, row_dict(plan_row), body)


@router.patch("/projects/{project_id}/plan")
def update_plan(project_id: str, body: PlanUpdate, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project = project_payload(conn, project_id)
        plan_row = project.get("plan")
        if not plan_row:
            raise HTTPException(409, "请首先生成叙事方案")
        return _update_plan(conn, project_id, plan_row, body)
