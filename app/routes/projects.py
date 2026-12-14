from __future__ import annotations

import sqlite3
import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.db import connect, now_iso, record_asset_role, row_dict
from app.schemas.project import ProjectInput, ProjectUpdate
from app.services.conditions import condition_summary, missing_conditions
from app.services.provider import get_provider_status


router = APIRouter(prefix="/api", tags=["projects"])


def project_payload(conn: sqlite3.Connection, project_id: str) -> dict[str, Any]:
    project_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not project_row:
        raise HTTPException(404, "项目不存在")
    project = row_dict(project_row)
    assets = [
        row_dict(row)
        for row in conn.execute(
            """
            SELECT
                a.*,
                (SELECT aa.analysis_json FROM asset_analyses aa
                    WHERE aa.asset_id = a.id ORDER BY aa.version DESC LIMIT 1) AS analysis_json,
                pa.id AS link_id,
                pa.role,
                pa.is_locked,
                pa.sort_order,
                pa.created_at AS linked_at
            FROM project_assets pa
            JOIN assets a ON a.id = pa.asset_id
            WHERE pa.project_id = ?
            ORDER BY pa.sort_order ASC, pa.created_at ASC
            """,
            (project_id,),
        )
    ]
    for asset in assets:
        asset["is_locked"] = bool(asset["is_locked"])
        asset["is_favorite"] = bool(asset["is_favorite"])
        asset["storage_path"] = asset["stored_name"]
        asset["file_url"] = f"/api/assets/{asset['id']}/file"
        analysis = asset.get("analysis")
        asset["analysis"] = analysis if isinstance(analysis, dict) else None
        asset["analysis_status"] = (
            str(analysis.get("status") or "draft") if analysis else "unreviewed"
        )
    plan_row = conn.execute(
        "SELECT * FROM plans WHERE project_id = ? ORDER BY version DESC LIMIT 1",
        (project_id,),
    ).fetchone()
    task_row = conn.execute(
        "SELECT * FROM generation_tasks WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
        (project_id,),
    ).fetchone()
    latest_task = row_dict(task_row) if task_row else None
    if latest_task:
        latest_task["parameters"] = latest_task.pop("params", {})
        latest_task["actual_prompt"] = latest_task.get("prompt", "")
        latest_task["model_version"] = (
            latest_task.get("model_version") or latest_task.get("model", "")
        )
        latest_task["provider_response"] = latest_task.pop(
            "provider_response",
            {},
        )
        latest_task["output"] = latest_task.pop("output", {})
        if latest_task.get("error_code") or latest_task.get("error_message"):
            latest_task["error"] = {
                "code": latest_task.get("error_code"),
                "message": latest_task.get("error_message"),
            }
            latest_task["code"] = latest_task.get("error_code")
    evaluation_row = conn.execute(
        "SELECT * FROM evaluations WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
        (project_id,),
    ).fetchone()
    payload = {
        **project,
        "assets": assets,
        "plan": row_dict(plan_row) if plan_row else None,
        "latest_task": latest_task,
        "evaluation": row_dict(evaluation_row) if evaluation_row else None,
        "provider": get_provider_status().__dict__,
    }
    missing = missing_conditions(payload)
    payload["missing_conditions"] = missing
    payload["condition_status"] = "complete" if not missing else "incomplete"
    payload["ready_for_generation"] = not missing
    payload["condition_summary"] = condition_summary(payload)
    return {
        **payload,
    }


@router.get("/projects")
def list_projects(request: Request) -> list[dict[str, Any]]:
    with connect(request.app.state.db_path) as conn:
        rows = conn.execute(
            """
            SELECT p.*,
                (SELECT COUNT(*) FROM project_assets pa WHERE pa.project_id = p.id) AS asset_count,
                (SELECT COUNT(*) FROM plans n WHERE n.project_id = p.id) AS plan_count
            FROM projects p
            ORDER BY p.updated_at DESC
            """
        ).fetchall()
        return [row_dict(row) for row in rows]


@router.post("/projects", status_code=201)
def create_project(body: ProjectInput, request: Request) -> dict[str, Any]:
    project_id = uuid.uuid4().hex
    created = now_iso()
    values = body.model_dump()
    asset_links = values.pop("asset_links")
    with connect(request.app.state.db_path) as conn:
        requested_asset_ids = {link["asset_id"] for link in asset_links}
        existing_asset_ids = {
            str(row["id"])
            for row in conn.execute(
                f"SELECT id FROM assets WHERE id IN ({','.join('?' for _ in requested_asset_ids)})",
                tuple(requested_asset_ids),
            )
        } if requested_asset_ids else set()
        missing_asset_ids = requested_asset_ids - existing_asset_ids
        if missing_asset_ids:
            raise HTTPException(
                422,
                f"以下参考资产不存在：{'、'.join(sorted(missing_asset_ids))}",
            )
        conn.execute(
            """
            INSERT INTO projects (
                id, title, product_name, marketing_goal, audience, tone,
                primary_selling_point, call_to_action, duration_seconds,
                aspect_ratio, platform, visual_style, required_elements,
                negative_constraints, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
            """,
            (
                project_id,
                values["title"],
                values["product_name"],
                values["marketing_goal"],
                values["audience"],
                values["tone"],
                values["primary_selling_point"],
                values["call_to_action"],
                values["duration_seconds"],
                values["aspect_ratio"],
                values["platform"],
                values["visual_style"],
                values["required_elements"],
                values["negative_constraints"],
                created,
                created,
            ),
        )
        for link in asset_links:
            conn.execute(
                """
                INSERT INTO project_assets (
                    id, project_id, asset_id, role, is_locked, sort_order, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uuid.uuid4().hex,
                    project_id,
                    link["asset_id"],
                    link["role"],
                    int(link["is_locked"]),
                    link["sort_order"],
                    created,
                ),
            )
            record_asset_role(conn, link["asset_id"], link["role"], created)
        return project_payload(conn, project_id)


@router.get("/projects/{project_id}")
def get_project(project_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        return project_payload(conn, project_id)


@router.patch("/projects/{project_id}")
def update_project(project_id: str, body: ProjectUpdate, request: Request) -> dict[str, Any]:
    updates = body.model_dump(exclude_none=True)
    with connect(request.app.state.db_path) as conn:
        if not updates:
            return project_payload(conn, project_id)
        assignments = ", ".join(f"{key} = ?" for key in updates)
        cursor = conn.execute(
            f"UPDATE projects SET {assignments}, updated_at = ? WHERE id = ?",
            (*updates.values(), now_iso(), project_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(404, "项目不存在")
        conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
        return project_payload(conn, project_id)


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, request: Request) -> None:
    with connect(request.app.state.db_path) as conn:
        cursor = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        if cursor.rowcount == 0:
            raise HTTPException(404, "项目不存在")
