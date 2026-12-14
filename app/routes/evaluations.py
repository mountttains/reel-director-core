from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.db import connect, now_iso
from app.routes.projects import project_payload
from app.services.evaluator import evaluate_plan


router = APIRouter(prefix="/api", tags=["evaluations"])


@router.post("/projects/{project_id}/evaluations", status_code=201)
@router.post("/projects/{project_id}/evaluate", status_code=201)
def evaluate(project_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project = project_payload(conn, project_id)
        plan_row = project.get("plan")
        if not plan_row:
            raise HTTPException(409, "请首先生成叙事方案")
        result = evaluate_plan(project, project["assets"], plan_row["plan"])
        evaluation_id = uuid.uuid4().hex
        created = now_iso()
        conn.execute(
            "INSERT INTO evaluations VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                evaluation_id,
                project_id,
                plan_row["id"],
                project["latest_task"]["id"] if project.get("latest_task") else None,
                json.dumps(
                    {
                        "score": result["score"],
                        "verdict": result["verdict"],
                        "summary": result["summary"],
                        "score_breakdown": result["score_breakdown"],
                        "basis": result["basis"],
                        "post_generation": result["post_generation"],
                    },
                    ensure_ascii=False,
                ),
                json.dumps(result["checks"], ensure_ascii=False),
                created,
            ),
        )
        return {"id": evaluation_id, **result, "created_at": created}
