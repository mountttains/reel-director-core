from __future__ import annotations

import hashlib
import json
import mimetypes
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.db import connect, now_iso, record_asset_role, row_dict
from app.routes.projects import project_payload
from app.services.conditions import missing_conditions
from app.services.evaluator import evaluate_plan
from app.services.media import probe_media
from app.services.provider import (
    SUPPORTED_STATUSES,
    TERMINAL_STATUSES,
    ProviderCallError,
    ProviderConfig,
    ProviderResult,
    download_output,
    evidence_sha256,
    get_provider_config,
    get_provider_status,
    output_url,
    poll_generation,
    submit_generation,
)


router = APIRouter(prefix="/api", tags=["generations"])


class GenerationRequest(BaseModel):
    model: str | None = Field(default=None, max_length=200)
    ratio: str | None = Field(
        default=None,
        pattern=r"^(9:16|16:9|1:1|4:3|3:4|21:9|2:3|3:2)$",
    )
    duration_seconds: int | None = Field(default=None, ge=2, le=60)
    resolution: str | None = Field(default=None, max_length=60)


def _provider_transport(request: Request):
    return getattr(request.app.state, "provider_http_transport", None)


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _status_url(raw: dict[str, Any]) -> str | None:
    queue = [raw]
    while queue:
        current = queue.pop(0)
        for key in ("status_url", "poll_url", "_status_url"):
            value = current.get(key)
            if isinstance(value, str) and value.strip():
                return value
        for key in ("data", "result"):
            value = current.get(key)
            if isinstance(value, dict):
                queue.append(value)
    return None


def _task_payload(row: Any) -> dict[str, Any]:
    payload = row_dict(row)
    params = payload.pop("params", {})
    provider_response = payload.pop("provider_response", {})
    output = payload.pop("output", {})
    payload["parameters"] = params if isinstance(params, dict) else {}
    payload["provider_response"] = (
        provider_response if isinstance(provider_response, dict) else {}
    )
    payload["output"] = output if isinstance(output, dict) else {}
    payload["actual_prompt"] = payload.get("prompt", "")
    payload["model_version"] = payload.get("model_version") or payload.get("model", "")
    payload["provider_output_url"] = output_url(payload["output"])
    if payload.get("error_code") or payload.get("error_message"):
        payload["error"] = {
            "code": payload.get("error_code"),
            "message": payload.get("error_message"),
        }
        payload["code"] = payload.get("error_code")
    return payload


def _server_parameters(
    project: dict[str, Any],
    plan_row: dict[str, Any],
    generation_request: GenerationRequest | None = None,
) -> dict[str, Any]:
    plan = plan_row.get("plan") or {}
    references = [
        {
            "asset_id": asset.get("id"),
            "role": asset.get("role"),
            "display_name": asset.get("display_name") or asset.get("filename"),
            "content_type": asset.get("content_type"),
            "sha256": asset.get("sha256"),
            "is_locked": bool(asset.get("is_locked")),
            "analysis_status": asset.get("analysis_status"),
            "analysis_version": (asset.get("analysis") or {}).get("version"),
            "analysis_sha256": (asset.get("analysis") or {}).get("input_sha256"),
            "analysis": asset.get("analysis"),
        }
        for asset in project.get("assets") or []
    ]
    shots = [
        {
            "index": shot.get("index"),
            "start_seconds": shot.get("start_seconds"),
            "end_seconds": shot.get("end_seconds"),
            "duration_seconds": shot.get("duration_seconds"),
            "prompt": shot.get("prompt"),
            "asset_ids": shot.get("asset_ids") or [],
        }
        for shot in plan.get("shots") or []
    ]
    requested = generation_request or GenerationRequest()
    return {
        "duration_seconds": project.get("duration_seconds"),
        "aspect_ratio": project.get("aspect_ratio"),
        "platform": project.get("platform"),
        "visual_style": project.get("visual_style"),
        "requested_model": requested.model,
        "requested_aspect_ratio": requested.ratio,
        "requested_duration_seconds": requested.duration_seconds,
        "requested_resolution": requested.resolution,
        "plan_id": plan_row.get("id"),
        "plan_version": plan_row.get("version"),
        "references": references,
        "shots": shots,
    }


def _provider_evidence(
    previous: dict[str, Any] | None,
    result: ProviderResult,
) -> dict[str, Any]:
    evidence = dict(previous or {})
    evidence.setdefault("submission", result.raw)
    evidence["latest"] = result.raw
    return evidence


def _set_project_status(conn, project_id: str, status: str, updated_at: str) -> None:
    conn.execute(
        "UPDATE projects SET status = ?, updated_at = ? WHERE id = ?",
        (status, updated_at, project_id),
    )


def _asset_type(content_type: str) -> str:
    if content_type.startswith("video/"):
        return "video"
    if content_type.startswith("image/"):
        return "image"
    if content_type.startswith("audio/"):
        return "audio"
    return "file"


def _output_suffix(content_type: str, url: str) -> str:
    suffixes = {
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "video/quicktime": ".mov",
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/webp": ".webp",
        "audio/mpeg": ".mp3",
        "audio/wav": ".wav",
    }
    suffix = Path(urlparse(url).path).suffix.lower()
    if suffix and len(suffix) <= 8 and suffix[1:].isalnum():
        return suffix
    return suffixes.get(content_type, mimetypes.guess_extension(content_type) or ".bin")


def _persist_success_output(
    request: Request,
    config: ProviderConfig,
    project_id: str,
    task_id: str,
    provider_output: dict[str, Any],
) -> dict[str, Any] | None:
    with connect(request.app.state.db_path) as conn:
        existing = conn.execute(
            """
            SELECT id, stored_name, sha256, size_bytes, content_type, file_url
            FROM (
                SELECT a.id, a.stored_name, a.sha256, a.size_bytes, a.content_type,
                    '/api/assets/' || a.id || '/file' AS file_url
                FROM assets a
                WHERE a.source = 'generated' AND a.source_task_id = ?
                ORDER BY a.created_at DESC
                LIMIT 1
            )
            """,
            (task_id,),
        ).fetchone()
        if existing:
            local_output = {
                **provider_output,
                "asset_id": existing["id"],
                "file_url": existing["file_url"],
                "sha256": existing["sha256"],
                "size_bytes": existing["size_bytes"],
                "content_type": existing["content_type"],
            }
            now = now_iso()
            conn.execute(
                """
                UPDATE generation_tasks
                SET status = 'succeeded', output_url = ?, output_json = ?,
                    error_code = NULL, error_message = NULL, completed_at = ?,
                    updated_at = ?
                WHERE id = ? AND project_id = ?
                """,
                (
                    existing["file_url"],
                    _json(local_output),
                    now,
                    now,
                    task_id,
                    project_id,
                ),
            )
            _set_project_status(conn, project_id, "succeeded", now)
            return local_output

    remote_url = output_url(provider_output)
    if not remote_url:
        raise ProviderCallError(
            "provider_output_missing",
            "Provider 报告成功，但响应中没有可下载的输出地址。",
        )
    data, content_type = download_output(
        config,
        remote_url,
        transport=_provider_transport(request),
    )
    asset_id = uuid.uuid4().hex
    suffix = _output_suffix(content_type, remote_url)
    stored_name = f"{asset_id}{suffix}"
    target = request.app.state.upload_dir / stored_name
    target.write_bytes(data)
    try:
        media = probe_media(target)
        created = now_iso()
        digest = hashlib.sha256(data).hexdigest()
        file_url = f"/api/assets/{asset_id}/file"
        local_output = {
            **provider_output,
            "asset_id": asset_id,
            "file_url": file_url,
            "sha256": digest,
            "size_bytes": len(data),
            "content_type": content_type,
        }
        with connect(request.app.state.db_path) as conn:
            existing = conn.execute(
                """
                SELECT id FROM assets
                WHERE source = 'generated' AND source_task_id = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (task_id,),
            ).fetchone()
            if existing:
                asset_id = str(existing["id"])
                file_url = f"/api/assets/{asset_id}/file"
                local_output.update(
                    {"asset_id": asset_id, "file_url": file_url}
                )
                target.unlink(missing_ok=True)
            else:
                project_row = conn.execute(
                    "SELECT title FROM projects WHERE id = ?",
                    (project_id,),
                ).fetchone()
                if not project_row:
                    raise HTTPException(404, "项目不存在")
                conn.execute(
                    """
                    INSERT INTO assets (
                        id, filename, stored_name, content_type, sha256, size_bytes,
                        media_json, asset_type, source, source_task_id, display_name,
                        description, is_favorite, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'generated', ?, ?, ?, 0, ?, ?)
                    """,
                    (
                        asset_id,
                        f"{project_row['title']}-{task_id[:8]}{suffix}",
                        stored_name,
                        content_type,
                        digest,
                        len(data),
                        _json(media),
                        _asset_type(content_type),
                        task_id,
                        f"{project_row['title']} 生成成片",
                        "由视频 Provider 成功输出自动回存。",
                        created,
                        created,
                    ),
                )
                sort_order = conn.execute(
                    """
                    SELECT COALESCE(MAX(sort_order), -1) + 1
                    FROM project_assets WHERE project_id = ?
                    """,
                    (project_id,),
                ).fetchone()[0]
                conn.execute(
                    """
                    INSERT INTO project_assets (
                        id, project_id, asset_id, role, is_locked, sort_order, created_at
                    ) VALUES (?, ?, ?, 'generated_film', 0, ?, ?)
                    """,
                    (
                        uuid.uuid4().hex,
                        project_id,
                        asset_id,
                        sort_order,
                        created,
                    ),
                )
                record_asset_role(conn, asset_id, "generated_film", created)
            conn.execute(
                """
                UPDATE generation_tasks
                SET status = 'succeeded', output_url = ?, output_json = ?,
                    error_code = NULL, error_message = NULL, completed_at = ?,
                    updated_at = ?
                WHERE id = ? AND project_id = ?
                """,
                (
                    file_url,
                    _json(local_output),
                    created,
                    created,
                    task_id,
                    project_id,
                ),
            )
            _set_project_status(conn, project_id, "succeeded", created)
        return local_output
    except Exception:
        target.unlink(missing_ok=True)
        raise


def _sync_success(
    request: Request,
    config: ProviderConfig,
    project_id: str,
    task_id: str,
    provider_output: dict[str, Any],
) -> None:
    try:
        _persist_success_output(
            request,
            config,
            project_id,
            task_id,
            provider_output,
        )
    except ProviderCallError as exc:
        now = now_iso()
        with connect(request.app.state.db_path) as conn:
            row = conn.execute(
                "SELECT output_json FROM generation_tasks WHERE id = ?",
                (task_id,),
            ).fetchone()
            current = row_dict(row).get("output", {}) if row else {}
            current = current if isinstance(current, dict) else {}
            current["asset_error"] = {"code": exc.code, "message": exc.message}
            conn.execute(
                """
                UPDATE generation_tasks
                SET output_json = ?, error_code = ?, error_message = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    _json(current),
                    "output_persist_failed",
                    f"Provider 已成功，但结果回存失败：{exc.message}",
                    now,
                    task_id,
                ),
            )
            _set_project_status(conn, project_id, "succeeded", now)


def _apply_provider_result(
    request: Request,
    config: ProviderConfig,
    project_id: str,
    task_id: str,
    result: ProviderResult,
) -> None:
    now = now_iso()
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            "SELECT provider_response_json, output_json FROM generation_tasks WHERE id = ?",
            (task_id,),
        ).fetchone()
        current = row_dict(row) if row else {}
        evidence = _provider_evidence(current.get("provider_response"), result)
        provider_output = result.output or current.get("output") or {}
        completed_at = now if result.status in TERMINAL_STATUSES else None
        conn.execute(
            """
            UPDATE generation_tasks
            SET provider_task_id = ?, model_version = ?, status = ?,
                provider_response_json = ?, output_json = ?,
                error_code = ?, error_message = ?, submitted_at = COALESCE(submitted_at, ?),
                completed_at = ?, updated_at = ?
            WHERE id = ? AND project_id = ?
            """,
            (
                result.provider_task_id,
                result.model_version,
                result.status,
                _json(evidence),
                _json(provider_output) if provider_output else None,
                result.error_code,
                result.error_message,
                now,
                completed_at,
                now,
                task_id,
                project_id,
            ),
        )
        _set_project_status(conn, project_id, result.status, now)
    if result.status == "succeeded":
        _sync_success(request, config, project_id, task_id, result.output)


def _mark_provider_failure(
    request: Request,
    project_id: str,
    task_id: str,
    error: ProviderCallError,
) -> None:
    now = now_iso()
    with connect(request.app.state.db_path) as conn:
        conn.execute(
            """
            UPDATE generation_tasks
            SET status = 'failed', error_code = ?, error_message = ?,
                completed_at = ?, updated_at = ?
            WHERE id = ? AND project_id = ?
            """,
            (error.code, error.message, now, now, task_id, project_id),
        )
        _set_project_status(conn, project_id, "failed", now)


@router.post("/projects/{project_id}/generations", status_code=201)
@router.post("/projects/{project_id}/generate", status_code=201)
def request_generation(
    project_id: str,
    request: Request,
    generation_request: GenerationRequest | None = None,
) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project = project_payload(conn, project_id)
        missing = missing_conditions(project)
        if missing:
            labels = "、".join(item["label"] for item in missing)
            raise HTTPException(409, f"项目条件尚未完整，不能提交生成：{labels}")
        plan_row = project.get("plan")
        if not plan_row:
            raise HTTPException(409, "请先完成叙事方案")
        preflight = evaluate_plan(project, project["assets"], plan_row["plan"])
        blocking = [check for check in preflight["checks"] if check["status"] == "fail"]
        if blocking:
            problems = "；".join(check["detail"] for check in blocking)
            raise HTTPException(409, f"生成前检查未通过：{problems}")
        config = get_provider_config()
        provider = get_provider_status()
        task_id = uuid.uuid4().hex
        created = now_iso()
        prompt = str(plan_row["plan"].get("prompt") or "").strip()
        if not prompt:
            raise HTTPException(409, "叙事方案没有可提交的生成提示词")
        parameters = _server_parameters(project, plan_row, generation_request)
        parameters["evidence_sha256"] = evidence_sha256(
            {"prompt": prompt, "parameters": parameters}
        )
        model = str(
            (generation_request.model if generation_request else None)
            or provider.model
            or ""
        )
        conn.execute(
            """
            INSERT INTO generation_tasks (
                id, project_id, plan_id, provider, model, model_version, prompt,
                params_json, status, provider_task_id, provider_response_json,
                output_json, output_url, error_code, error_message, submitted_at,
                completed_at, created_at, updated_at
            ) VALUES (
                ?, ?, ?, ?, ?, '', ?, ?, 'pending', NULL, NULL, NULL, NULL,
                NULL, NULL, NULL, NULL, ?, ?
            )
            """,
            (
                task_id,
                project_id,
                plan_row["id"],
                provider.name,
                model,
                prompt,
                _json(parameters),
                created,
                created,
            ),
        )
        _set_project_status(conn, project_id, "pending", created)
        row = conn.execute(
            "SELECT * FROM generation_tasks WHERE id = ?",
            (task_id,),
        ).fetchone()
        pending_task = _task_payload(row)

    if not config.configured:
        _mark_provider_failure(
            request,
            project_id,
            task_id,
            ProviderCallError(
                "provider_not_configured",
                provider.message,
            ),
        )
    else:
        try:
            result = submit_generation(
                config,
                prompt=prompt,
                parameters=parameters,
                model=model or None,
                transport=_provider_transport(request),
            )
            _apply_provider_result(request, config, project_id, task_id, result)
        except ProviderCallError as exc:
            _mark_provider_failure(request, project_id, task_id, exc)

    with connect(request.app.state.db_path) as conn:
        return _task_payload(
            conn.execute(
                "SELECT * FROM generation_tasks WHERE id = ?",
                (task_id,),
            ).fetchone()
        )


@router.get("/projects/{project_id}/generations/{task_id}")
def get_generation(project_id: str, task_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        task = conn.execute(
            "SELECT * FROM generation_tasks WHERE id = ? AND project_id = ?",
            (task_id, project_id),
        ).fetchone()
        if not task:
            raise HTTPException(404, "生成任务不存在")
        task_data = _task_payload(task)
        project_payload(conn, project_id)

    if (
        task_data.get("provider_task_id")
        and task_data.get("status") not in TERMINAL_STATUSES
    ):
        config = get_provider_config()
        if config.configured:
            try:
                result = poll_generation(
                    config,
                    provider_task_id=str(task_data["provider_task_id"]),
                    status_url=_status_url(task_data.get("provider_response") or {}),
                    transport=_provider_transport(request),
                )
                _apply_provider_result(request, config, project_id, task_id, result)
            except ProviderCallError as exc:
                now = now_iso()
                with connect(request.app.state.db_path) as conn:
                    conn.execute(
                        """
                        UPDATE generation_tasks
                        SET error_code = ?, error_message = ?, updated_at = ?
                        WHERE id = ? AND project_id = ?
                        """,
                        (exc.code, exc.message, now, task_id, project_id),
                    )
        else:
            now = now_iso()
            with connect(request.app.state.db_path) as conn:
                conn.execute(
                    """
                    UPDATE generation_tasks
                    SET error_code = 'provider_not_configured',
                        error_message = ?, updated_at = ?
                    WHERE id = ? AND project_id = ?
                    """,
                    (get_provider_status().message, now, task_id, project_id),
                )

    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM generation_tasks WHERE id = ? AND project_id = ?",
            (task_id, project_id),
        ).fetchone()
        payload = _task_payload(row)
        if payload["status"] not in SUPPORTED_STATUSES:
            raise HTTPException(500, "生成任务包含不支持的状态")
        return payload


@router.get("/provider")
def provider_status() -> dict[str, Any]:
    status = get_provider_status()
    payload = status.__dict__
    if not status.configured:
        payload["code"] = "provider_not_configured"
    return payload
