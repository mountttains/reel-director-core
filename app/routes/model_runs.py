from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from app.db import connect, row_dict


router = APIRouter(prefix="/api", tags=["model-runs"])


@router.get("/model-runs")
def list_model_runs(
    request: Request,
    run_type: str = "",
    status: str = "",
    project_id: str = "",
    asset_id: str = "",
    task_id: str = "",
    limit: int = Query(default=100, ge=1, le=500),
) -> list[dict]:
    filters: list[str] = []
    values: list[object] = []
    for column, value in (
        ("run_type", run_type),
        ("status", status),
        ("project_id", project_id),
        ("asset_id", asset_id),
        ("task_id", task_id),
    ):
        if value:
            filters.append(f"{column} = ?")
            values.append(value)
    where = f"WHERE {' AND '.join(filters)}" if filters else ""
    with connect(request.app.state.db_path) as conn:
        rows = conn.execute(
            f"""
            SELECT * FROM model_runs
            {where}
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (*values, limit),
        ).fetchall()
        return [row_dict(row) for row in rows]


@router.get("/model-runs/{run_id}")
def get_model_run(run_id: str, request: Request) -> dict:
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM model_runs WHERE id = ?",
            (run_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "模型运行记录不存在")
        return row_dict(row)
