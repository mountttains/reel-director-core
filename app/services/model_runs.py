from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from app.db import connect, now_iso, row_dict


RUN_STATUSES = frozenset(
    {"pending", "running", "succeeded", "failed", "cancelled", "expired"}
)


def _json(value: Any) -> str | None:
    if value is None:
        return None
    return json.dumps(value, ensure_ascii=False)


def start_model_run(
    db_path: Path,
    *,
    run_type: str,
    provider: str,
    model: str,
    prompt_version: str = "",
    project_id: str | None = None,
    asset_id: str | None = None,
    analysis_id: str | None = None,
    task_id: str | None = None,
    input_sha256: str = "",
    request: dict[str, Any] | None = None,
) -> dict[str, Any]:
    run_id = uuid.uuid4().hex
    created = now_iso()
    with connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO model_runs (
                id, run_type, status, provider, model, model_version,
                prompt_version, project_id, asset_id, analysis_id, task_id,
                input_sha256, request_json, response_json, usage_json,
                cost_json, error_code, error_message, latency_ms, started_at,
                completed_at, created_at, updated_at
            ) VALUES (
                ?, ?, 'running', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, NULL, NULL,
                NULL, NULL, NULL, NULL, ?, NULL, ?, ?
            )
            """,
            (
                run_id,
                run_type,
                provider,
                model,
                prompt_version,
                project_id,
                asset_id,
                analysis_id,
                task_id,
                input_sha256,
                _json(request),
                created,
                created,
                created,
            ),
        )
        return row_dict(
            conn.execute("SELECT * FROM model_runs WHERE id = ?", (run_id,)).fetchone()
        )


def finish_model_run(
    db_path: Path,
    run_id: str,
    *,
    status: str,
    model_version: str = "",
    analysis_id: str | None = None,
    input_sha256: str = "",
    request: dict[str, Any] | None = None,
    response: dict[str, Any] | None = None,
    usage: dict[str, Any] | None = None,
    cost: dict[str, Any] | None = None,
    error_code: str | None = None,
    error_message: str | None = None,
    latency_ms: int | None = None,
) -> dict[str, Any]:
    if status not in RUN_STATUSES:
        raise ValueError(f"不支持的模型运行状态：{status}")
    completed = now_iso()
    with connect(db_path) as conn:
        cursor = conn.execute(
            """
            UPDATE model_runs
            SET status = ?,
                model_version = CASE
                    WHEN ? != '' THEN ?
                    ELSE model_version
                END,
                analysis_id = COALESCE(?, analysis_id),
                input_sha256 = CASE
                    WHEN ? != '' THEN ?
                    ELSE input_sha256
                END,
                request_json = COALESCE(?, request_json),
                response_json = COALESCE(?, response_json),
                usage_json = COALESCE(?, usage_json),
                cost_json = COALESCE(?, cost_json),
                error_code = ?,
                error_message = ?,
                latency_ms = COALESCE(?, latency_ms),
                completed_at = CASE
                    WHEN ? IN (
                        'succeeded', 'failed', 'cancelled', 'expired'
                    ) THEN ?
                    ELSE completed_at
                END,
                updated_at = ?
            WHERE id = ?
            """,
            (
                status,
                model_version,
                model_version,
                analysis_id,
                input_sha256,
                input_sha256,
                _json(request),
                _json(response),
                _json(usage),
                _json(cost),
                error_code,
                error_message,
                latency_ms,
                status,
                completed,
                completed,
                run_id,
            ),
        )
        if cursor.rowcount == 0:
            raise KeyError(run_id)
        return row_dict(
            conn.execute("SELECT * FROM model_runs WHERE id = ?", (run_id,)).fetchone()
        )
