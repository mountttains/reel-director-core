from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from app.db import connect, now_iso, record_asset_role, row_dict
from app.routes.projects import project_payload
from app.schemas.asset import (
    AssetAnalysisInput,
    AssetUpdate,
    ProjectAssetLinkInput,
    ProjectAssetLinkUpdate,
)
from app.services.media import probe_media
from app.services.model_runs import finish_model_run, start_model_run
from app.services.vision import (
    VisionCallError,
    analyze_asset,
    get_vision_config,
    get_vision_status,
)


router = APIRouter(prefix="/api", tags=["assets"])

ALLOWED_EXTENSIONS = {
    ".bmp",
    ".gif",
    ".heic",
    ".jpeg",
    ".jpg",
    ".png",
    ".tif",
    ".tiff",
    ".webp",
    ".avif",
    ".mp4",
    ".mov",
    ".m4v",
    ".webm",
    ".avi",
    ".mkv",
    ".mpeg",
    ".mpg",
    ".aac",
    ".flac",
    ".m4a",
    ".mp3",
    ".ogg",
    ".wav",
    ".txt",
    ".md",
    ".csv",
    ".json",
    ".srt",
    ".vtt",
    ".pdf",
    ".doc",
    ".docx",
    ".ppt",
    ".pptx",
    ".xls",
    ".xlsx",
    ".zip",
}
ASSET_ROLES = {
    "product",
    "person",
    "scene",
    "style",
    "first_frame",
    "last_frame",
    "reference_video",
    "generated_film",
}
ASSET_ROLE_ALIASES = {
    "generated": "generated_film",
    "generated_result": "generated_film",
    "generated_video": "generated_film",
    "output": "generated_film",
    "style_reference": "style",
}
ASSET_TYPES = {"image", "video", "audio", "text", "file"}
ASSET_COLLECTIONS = {"all", "recent", "favorites"}


def normalize_asset_role(role: str) -> str:
    normalized = ASSET_ROLE_ALIASES.get(role, role)
    if normalized not in ASSET_ROLES:
        raise HTTPException(422, "不支持的资产用途")
    return normalized


def asset_type_for(content_type: str, suffix: str) -> str:
    if content_type.startswith("image/") or suffix in {
        ".avif",
        ".bmp",
        ".gif",
        ".heic",
        ".jpeg",
        ".jpg",
        ".png",
        ".tif",
        ".tiff",
        ".webp",
    }:
        return "image"
    if content_type.startswith("video/") or suffix in {
        ".avi",
        ".m4v",
        ".mkv",
        ".mov",
        ".mp4",
        ".mpeg",
        ".mpg",
        ".webm",
    }:
        return "video"
    if content_type.startswith("audio/") or suffix in {
        ".aac",
        ".flac",
        ".m4a",
        ".mp3",
        ".ogg",
        ".wav",
    }:
        return "audio"
    if content_type.startswith("text/") or suffix in {
        ".csv",
        ".json",
        ".md",
        ".srt",
        ".txt",
        ".vtt",
    }:
        return "text"
    return "file"


def asset_payload(row: Any) -> dict[str, Any]:
    asset = row_dict(row)
    asset["is_favorite"] = bool(asset.get("is_favorite"))
    asset["storage_path"] = asset["stored_name"]
    asset["file_url"] = f"/api/assets/{asset['id']}/file"
    role_value = asset.pop("role_list", None)
    asset["roles"] = sorted(role for role in str(role_value or "").split(",") if role)
    asset["usage_roles"] = list(asset["roles"])
    asset["last_used_at"] = asset.get("last_used_at")
    asset["project_count"] = int(asset.get("project_count") or 0)
    if not isinstance(asset.get("media"), dict):
        asset["media"] = {
            "status": "unavailable",
            "reason": "media_facts_not_recorded",
        }
    analysis = asset.get("analysis")
    if not isinstance(analysis, dict):
        analysis = None
    asset["analysis"] = analysis
    asset["analysis_status"] = (
        str(analysis.get("status") or "draft") if analysis else "unreviewed"
    )
    return asset


async def save_upload(
    request: Request,
    file: UploadFile,
    *,
    source: str = "upload",
    source_task_id: str | None = None,
) -> dict[str, Any]:
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(415, "不支持该文件格式")

    asset_id = uuid.uuid4().hex
    stored_name = f"{asset_id}{suffix}"
    target = request.app.state.upload_dir / stored_name
    max_bytes = int(os.getenv("REEL_DIRECTOR_MAX_UPLOAD_MB", "50")) * 1024 * 1024
    digest = hashlib.sha256()
    size = 0
    try:
        with target.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > max_bytes:
                    raise HTTPException(413, "文件超过上传上限")
                digest.update(chunk)
                output.write(chunk)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    if size == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(400, "文件不能为空")

    safe_name = Path(file.filename or f"asset{suffix}").name
    content_type = (
        file.content_type
        or mimetypes.guess_type(safe_name)[0]
        or "application/octet-stream"
    )
    media = probe_media(target)
    created = now_iso()
    record = {
        "id": asset_id,
        "filename": safe_name,
        "stored_name": stored_name,
        "content_type": content_type,
        "sha256": digest.hexdigest(),
        "size_bytes": size,
        "media": media,
        "asset_type": asset_type_for(content_type, suffix),
        "source": source,
        "source_task_id": source_task_id,
        "display_name": safe_name,
        "description": "",
        "is_favorite": False,
        "created_at": created,
        "updated_at": created,
    }
    with connect(request.app.state.db_path) as conn:
        conn.execute(
            """
            INSERT INTO assets (
                id, filename, stored_name, content_type, sha256, size_bytes, media_json,
                asset_type, source, source_task_id, display_name, description,
                is_favorite, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["filename"],
                record["stored_name"],
                record["content_type"],
                record["sha256"],
                record["size_bytes"],
                json.dumps(record["media"], ensure_ascii=False),
                record["asset_type"],
                record["source"],
                record["source_task_id"],
                record["display_name"],
                record["description"],
                int(record["is_favorite"]),
                record["created_at"],
                record["updated_at"],
            ),
        )
    record["file_url"] = f"/api/assets/{asset_id}/file"
    return record


def link_asset(
    request: Request,
    project_id: str,
    *,
    asset_id: str,
    role: str,
    is_locked: bool,
    sort_order: int,
) -> dict[str, Any]:
    role = normalize_asset_role(role)
    with connect(request.app.state.db_path) as conn:
        project_payload(conn, project_id)
        if not conn.execute("SELECT 1 FROM assets WHERE id = ?", (asset_id,)).fetchone():
            raise HTTPException(404, "资产不存在")
        existing = conn.execute(
            "SELECT id FROM project_assets WHERE project_id = ? AND asset_id = ? AND role = ?",
            (project_id, asset_id, role),
        ).fetchone()
        if existing:
            link_id = existing["id"]
            conn.execute(
                "UPDATE project_assets SET is_locked = ?, sort_order = ? WHERE id = ?",
                (int(is_locked), sort_order, link_id),
            )
        else:
            link_id = uuid.uuid4().hex
            conn.execute(
                """
                INSERT INTO project_assets (
                    id, project_id, asset_id, role, is_locked, sort_order, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    link_id,
                    project_id,
                    asset_id,
                    role,
                    int(is_locked),
                    sort_order,
                    now_iso(),
                ),
            )
        record_asset_role(conn, asset_id, role)
        conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
        conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now_iso(), project_id))
        row = conn.execute(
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
            WHERE pa.id = ?
            """,
            (link_id,),
        ).fetchone()
        result = row_dict(row)
        result["is_locked"] = bool(result["is_locked"])
        result["is_favorite"] = bool(result["is_favorite"])
        result["storage_path"] = result["stored_name"]
        result["file_url"] = f"/api/assets/{result['id']}/file"
        return result


@router.get("/assets")
def list_assets(
    request: Request,
    q: str = "",
    asset_type: str = "",
    role: str = "",
    favorite: bool = False,
    view: str = "all",
) -> list[dict[str, Any]]:
    if view not in ASSET_COLLECTIONS:
        raise HTTPException(422, "不支持的资产视图")
    if asset_type and asset_type not in ASSET_TYPES:
        raise HTTPException(422, "不支持的素材类型")
    clauses: list[str] = []
    params: list[Any] = []
    if q.strip():
        clauses.append("(a.display_name LIKE ? OR a.filename LIKE ? OR a.description LIKE ?)")
        term = f"%{q.strip()}%"
        params.extend([term, term, term])
    if asset_type:
        clauses.append("a.asset_type = ?")
        params.append(asset_type)
    if favorite or view == "favorites":
        clauses.append("a.is_favorite = 1")
    if view == "recent":
        clauses.append(
            "EXISTS (SELECT 1 FROM project_assets recent_pa WHERE recent_pa.asset_id = a.id)"
        )
    if role:
        role = normalize_asset_role(role)
        clauses.append(
            """(
                EXISTS (SELECT 1 FROM asset_roles ar WHERE ar.asset_id = a.id AND ar.role = ?)
                OR EXISTS (SELECT 1 FROM project_assets pa WHERE pa.asset_id = a.id AND pa.role = ?)
            )"""
        )
        params.extend([role, role])
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    order = (
        "ORDER BY last_used_at DESC, a.updated_at DESC, a.created_at DESC"
        if view == "recent"
        else "ORDER BY a.updated_at DESC, a.created_at DESC"
    )
    with connect(request.app.state.db_path) as conn:
        rows = conn.execute(
            f"""
            SELECT a.*,
                (SELECT aa.analysis_json FROM asset_analyses aa
                    WHERE aa.asset_id = a.id ORDER BY aa.version DESC LIMIT 1) AS analysis_json,
                (SELECT COUNT(DISTINCT pa.project_id) FROM project_assets pa WHERE pa.asset_id = a.id) AS project_count,
                (SELECT MAX(pa.created_at) FROM project_assets pa WHERE pa.asset_id = a.id) AS last_used_at,
                (SELECT GROUP_CONCAT(DISTINCT role) FROM (
                    SELECT ar.role AS role FROM asset_roles ar WHERE ar.asset_id = a.id
                    UNION
                    SELECT pa.role AS role FROM project_assets pa WHERE pa.asset_id = a.id
                )) AS role_list
            FROM assets a
            {where}
            {order}
            """,
            params,
        ).fetchall()
        return [asset_payload(row) for row in rows]


@router.post("/assets", status_code=201)
async def upload_asset(
    request: Request,
    file: UploadFile = File(...),
    display_name: str | None = Form(default=None),
    description: str = Form(default=""),
    role: str | None = Form(default=None),
) -> dict[str, Any]:
    normalized_role = normalize_asset_role(role) if role else None
    record = await save_upload(request, file)
    if display_name and display_name.strip():
        record["display_name"] = display_name.strip()[:160]
    record["description"] = description.strip()[:1000]
    with connect(request.app.state.db_path) as conn:
        conn.execute(
            "UPDATE assets SET display_name = ?, description = ? WHERE id = ?",
            (record["display_name"], record["description"], record["id"]),
        )
        if normalized_role:
            record_asset_role(conn, record["id"], normalized_role, record["created_at"])
    record["roles"] = [normalized_role] if normalized_role else []
    record["usage_roles"] = list(record["roles"])
    return record


@router.get("/assets/{asset_id}")
def get_asset(asset_id: str, request: Request) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            """
            SELECT a.*,
                (SELECT aa.analysis_json FROM asset_analyses aa
                    WHERE aa.asset_id = a.id ORDER BY aa.version DESC LIMIT 1) AS analysis_json,
                (SELECT COUNT(DISTINCT pa.project_id) FROM project_assets pa WHERE pa.asset_id = a.id) AS project_count,
                (SELECT MAX(pa.created_at) FROM project_assets pa WHERE pa.asset_id = a.id) AS last_used_at,
                (SELECT GROUP_CONCAT(DISTINCT role) FROM (
                    SELECT ar.role AS role FROM asset_roles ar WHERE ar.asset_id = a.id
                    UNION
                    SELECT pa.role AS role FROM project_assets pa WHERE pa.asset_id = a.id
                )) AS role_list
            FROM assets a
            WHERE a.id = ?
            """,
            (asset_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "资产不存在")
        asset = asset_payload(row)
        asset["projects"] = [
            dict(link)
            for link in conn.execute(
                """
                SELECT pa.id AS link_id, pa.project_id, p.title AS project_title,
                    pa.role, pa.is_locked, pa.sort_order, pa.created_at
                FROM project_assets pa
                JOIN projects p ON p.id = pa.project_id
                WHERE pa.asset_id = ?
                ORDER BY pa.created_at DESC
                """,
                (asset_id,),
            ).fetchall()
        ]
        for link in asset["projects"]:
            link["is_locked"] = bool(link["is_locked"])
        task_row = None
        if asset.get("source_task_id"):
            task_row = conn.execute(
                """
                SELECT gt.*, p.title AS project_title
                FROM generation_tasks gt
                LEFT JOIN projects p ON p.id = gt.project_id
                WHERE gt.id = ?
                """,
                (asset["source_task_id"],),
            ).fetchone()
        asset["source_task"] = row_dict(task_row) if task_row else None
        return asset


def save_asset_analysis(
    request: Request,
    asset_id: str,
    analysis: AssetAnalysisInput,
    *,
    source: str,
    model: str = "",
    prompt_version: str = "",
    input_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload = analysis.model_dump()
    prompt_version = prompt_version or (
        "vision-condition.v1" if source == "vision" else "manual-condition.v1"
    )
    with connect(request.app.state.db_path) as conn:
        asset = conn.execute(
            "SELECT id, sha256 FROM assets WHERE id = ?",
            (asset_id,),
        ).fetchone()
        if not asset:
            raise HTTPException(404, "资产不存在")
        version = int(
            conn.execute(
                "SELECT COALESCE(MAX(version), 0) + 1 FROM asset_analyses WHERE asset_id = ?",
                (asset_id,),
            ).fetchone()[0]
        )
        input_sha256 = hashlib.sha256(
            json.dumps(
                {
                    "asset_sha256": asset["sha256"],
                    "source": source,
                    "model": model,
                    "prompt_version": prompt_version,
                    "input_context": input_context or {},
                },
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
        ).hexdigest()
        analysis_id = uuid.uuid4().hex
        created = now_iso()
        stored_analysis = {
            **payload,
            "id": analysis_id,
            "version": version,
            "source": source,
            "model": model,
            "prompt_version": prompt_version,
            "input_sha256": input_sha256,
            "created_at": created,
        }
        conn.execute(
            """
            INSERT INTO asset_analyses (
                id, asset_id, version, source, model, prompt_version, status,
                analysis_json, input_sha256, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                analysis_id,
                asset_id,
                version,
                source,
                model,
                prompt_version,
                payload["status"],
                json.dumps(stored_analysis, ensure_ascii=False),
                input_sha256,
                created,
            ),
        )
        return {
            "id": analysis_id,
            "asset_id": asset_id,
            "version": version,
            "source": source,
            "model": model,
            "prompt_version": prompt_version,
            "analysis": stored_analysis,
            "input_sha256": input_sha256,
            "created_at": created,
        }


@router.get("/assets/{asset_id}/analyses")
def list_asset_analyses(asset_id: str, request: Request) -> list[dict[str, Any]]:
    with connect(request.app.state.db_path) as conn:
        if not conn.execute("SELECT 1 FROM assets WHERE id = ?", (asset_id,)).fetchone():
            raise HTTPException(404, "资产不存在")
        rows = conn.execute(
            """
            SELECT id, asset_id, version, source, model, prompt_version, status,
                analysis_json, input_sha256, created_at
            FROM asset_analyses
            WHERE asset_id = ?
            ORDER BY version DESC
            """,
            (asset_id,),
        ).fetchall()
        return [row_dict(row) for row in rows]


@router.post("/assets/{asset_id}/analyses", status_code=201)
def create_manual_asset_analysis(
    asset_id: str,
    body: AssetAnalysisInput,
    request: Request,
) -> dict[str, Any]:
    return save_asset_analysis(
        request,
        asset_id,
        body,
        source="manual",
    )


@router.post("/assets/{asset_id}/analyses/auto", status_code=201)
def create_auto_asset_analysis(asset_id: str, request: Request) -> dict[str, Any]:
    config = get_vision_config()
    if not config.configured:
        raise HTTPException(409, get_vision_status().message)
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            """
            SELECT a.id, a.filename, a.stored_name, a.content_type,
                a.display_name, GROUP_CONCAT(DISTINCT ar.role) AS role_list
            FROM assets a
            LEFT JOIN asset_roles ar ON ar.asset_id = a.id
            WHERE a.id = ?
            GROUP BY a.id
            """,
            (asset_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "资产不存在")
        asset = dict(row)
    path = request.app.state.upload_dir / asset["stored_name"]
    if not path.is_file():
        raise HTTPException(404, "资产文件不存在")
    roles = sorted(role for role in str(asset.get("role_list") or "").split(",") if role)
    prompt_version = "vision-condition.v1"
    run = start_model_run(
        request.app.state.db_path,
        run_type="vision_analysis",
        provider=config.name,
        model=config.model,
        prompt_version=prompt_version,
        asset_id=asset_id,
        request={
            "asset_id": asset_id,
            "content_type": asset["content_type"],
            "roles": roles,
            "display_name": asset["display_name"],
            "frame_limit": 4,
            "prompt_version": prompt_version,
        },
    )
    started = time.perf_counter()
    try:
        analysis, raw, media_inputs = analyze_asset(
            config,
            path=path,
            content_type=asset["content_type"],
            filename=asset["filename"],
            display_name=asset["display_name"],
            roles=roles,
            transport=getattr(request.app.state, "vision_http_transport", None),
        )
    except VisionCallError as exc:
        finish_model_run(
            request.app.state.db_path,
            run["id"],
            status="failed",
            error_code=exc.code,
            error_message=exc.message,
            latency_ms=round((time.perf_counter() - started) * 1000),
        )
        raise HTTPException(502, f"{exc.code}: {exc.message}") from exc
    except Exception as exc:
        finish_model_run(
            request.app.state.db_path,
            run["id"],
            status="failed",
            error_code="vision_unexpected_error",
            error_message=f"视觉模型调用发生未预期错误：{type(exc).__name__}。",
            latency_ms=round((time.perf_counter() - started) * 1000),
        )
        raise
    media_input_sha256 = hashlib.sha256(
        "\n".join(media_inputs).encode("utf-8")
    ).hexdigest()
    try:
        saved = save_asset_analysis(
            request,
            asset_id,
            analysis,
            source="vision",
            model=config.model,
            prompt_version=prompt_version,
            input_context={
                "media_input_sha256": media_input_sha256,
                "frame_count": len(media_inputs),
                "roles": roles,
            },
        )
    except Exception as exc:
        finish_model_run(
            request.app.state.db_path,
            run["id"],
            status="failed",
            error_code="analysis_persist_failed",
            error_message=f"模型已返回，但分析版本保存失败：{type(exc).__name__}。",
            latency_ms=round((time.perf_counter() - started) * 1000),
        )
        raise
    usage = raw.get("usage")
    finish_model_run(
        request.app.state.db_path,
        run["id"],
        status="succeeded",
        model_version=str(raw.get("model") or config.model),
        analysis_id=saved["id"],
        input_sha256=saved["input_sha256"],
        response=raw,
        usage=usage if isinstance(usage, dict) else None,
        latency_ms=round((time.perf_counter() - started) * 1000),
    )
    return {**saved, "model_run_id": run["id"]}


@router.get("/vision-provider")
def vision_provider_status() -> dict[str, Any]:
    status = get_vision_status()
    payload = status.__dict__.copy()
    if not status.configured:
        payload["code"] = "vision_provider_not_configured"
    return payload


@router.patch("/assets/{asset_id}")
def update_asset(asset_id: str, body: AssetUpdate, request: Request) -> dict[str, Any]:
    updates = body.model_dump(exclude_none=True)
    with connect(request.app.state.db_path) as conn:
        if not conn.execute("SELECT 1 FROM assets WHERE id = ?", (asset_id,)).fetchone():
            raise HTTPException(404, "资产不存在")
        if updates:
            if "is_favorite" in updates:
                updates["is_favorite"] = int(updates["is_favorite"])
            assignments = ", ".join(f"{key} = ?" for key in updates)
            conn.execute(
                f"UPDATE assets SET {assignments}, updated_at = ? WHERE id = ?",
                (*updates.values(), now_iso(), asset_id),
            )
        row = conn.execute(
            """
            SELECT a.*,
                (SELECT aa.analysis_json FROM asset_analyses aa
                    WHERE aa.asset_id = a.id ORDER BY aa.version DESC LIMIT 1) AS analysis_json,
                (SELECT COUNT(DISTINCT pa.project_id) FROM project_assets pa WHERE pa.asset_id = a.id) AS project_count,
                (SELECT MAX(pa.created_at) FROM project_assets pa WHERE pa.asset_id = a.id) AS last_used_at,
                (SELECT GROUP_CONCAT(DISTINCT role) FROM (
                    SELECT ar.role AS role FROM asset_roles ar WHERE ar.asset_id = a.id
                    UNION
                    SELECT pa.role AS role FROM project_assets pa WHERE pa.asset_id = a.id
                )) AS role_list
            FROM assets a
            WHERE a.id = ?
            """,
            (asset_id,),
        ).fetchone()
        return asset_payload(row)


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: str, request: Request) -> None:
    with connect(request.app.state.db_path) as conn:
        row = conn.execute("SELECT stored_name FROM assets WHERE id = ?", (asset_id,)).fetchone()
        if not row:
            raise HTTPException(404, "资产不存在")
        conn.execute("DELETE FROM assets WHERE id = ?", (asset_id,))
    (request.app.state.upload_dir / row["stored_name"]).unlink(missing_ok=True)


@router.get("/assets/{asset_id}/file")
def asset_file(asset_id: str, request: Request) -> FileResponse:
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            "SELECT stored_name, content_type, filename FROM assets WHERE id = ?",
            (asset_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "资产不存在")
    path = request.app.state.upload_dir / row["stored_name"]
    if not path.is_file():
        raise HTTPException(404, "资产文件不存在")
    return FileResponse(path, media_type=row["content_type"], filename=row["filename"])


async def save_generated_result(
    request: Request,
    project_id: str,
    task_id: str,
    file: UploadFile,
    display_name: str | None,
) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        project_payload(conn, project_id)
        task = conn.execute(
            """
            SELECT id, status, provider_task_id, output_url
            FROM generation_tasks WHERE id = ? AND project_id = ?
            """,
            (task_id, project_id),
        ).fetchone()
        if not task:
            raise HTTPException(404, "生成任务不存在")
        if task["status"] != "succeeded" or not task["provider_task_id"]:
            raise HTTPException(
                409,
                "只有 Provider 返回成功的任务才能回存生成结果",
            )
        if task["output_url"]:
            raise HTTPException(409, "该生成任务已有服务端回存结果")

    record = await save_upload(
        request,
        file,
        source="generated",
        source_task_id=task_id,
    )
    asset_id = record["id"]
    try:
        with connect(request.app.state.db_path) as conn:
            task = conn.execute(
                """
                SELECT id, output_json
                FROM generation_tasks WHERE id = ? AND project_id = ?
                """,
                (task_id, project_id),
            ).fetchone()
            if not task:
                raise HTTPException(404, "生成任务不存在")
            created = now_iso()
            name = (display_name or "").strip()[:160] or record["display_name"]
            file_url = f"/api/assets/{asset_id}/file"
            conn.execute(
                "UPDATE assets SET display_name = ?, updated_at = ? WHERE id = ?",
                (name, created, asset_id),
            )
            sort_order = conn.execute(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM project_assets WHERE project_id = ?",
                (project_id,),
            ).fetchone()[0]
            conn.execute(
                """
                INSERT INTO project_assets (
                    id, project_id, asset_id, role, is_locked, sort_order, created_at
                ) VALUES (?, ?, ?, 'generated_film', 0, ?, ?)
                """,
                (uuid.uuid4().hex, project_id, asset_id, sort_order, created),
            )
            record_asset_role(conn, asset_id, "generated_film", created)
            provider_output = row_dict(task).get("output", {})
            provider_output = provider_output if isinstance(provider_output, dict) else {}
            provider_output.update(
                {
                    "asset_id": asset_id,
                    "file_url": file_url,
                    "sha256": record["sha256"],
                    "size_bytes": record["size_bytes"],
                    "content_type": record["content_type"],
                }
            )
            conn.execute(
                """
                UPDATE generation_tasks
                SET status = 'succeeded', output_url = ?, error_message = NULL,
                    output_json = ?, completed_at = COALESCE(completed_at, ?),
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    file_url,
                    json.dumps(provider_output, ensure_ascii=False),
                    created,
                    created,
                    task_id,
                ),
            )
            conn.execute(
                "UPDATE projects SET status = 'succeeded', updated_at = ? WHERE id = ?",
                (created, project_id),
            )
            row = conn.execute(
                """
                SELECT a.*, pa.id AS link_id, pa.role, pa.is_locked, pa.sort_order,
                    pa.created_at AS linked_at,
                    (SELECT COUNT(DISTINCT other.project_id) FROM project_assets other WHERE other.asset_id = a.id) AS project_count,
                    (SELECT MAX(other.created_at) FROM project_assets other WHERE other.asset_id = a.id) AS last_used_at,
                    (SELECT GROUP_CONCAT(DISTINCT role) FROM (
                        SELECT ar.role AS role FROM asset_roles ar WHERE ar.asset_id = a.id
                        UNION
                        SELECT other.role AS role FROM project_assets other WHERE other.asset_id = a.id
                    )) AS role_list
                FROM assets a
                JOIN project_assets pa ON pa.asset_id = a.id
                WHERE a.id = ? AND pa.project_id = ? AND pa.role = 'generated_film'
                ORDER BY pa.created_at DESC
                LIMIT 1
                """,
                (asset_id, project_id),
            ).fetchone()
            result = asset_payload(row)
            result["link_id"] = row["link_id"]
            result["role"] = row["role"]
            result["is_locked"] = bool(row["is_locked"])
            result["linked_at"] = row["linked_at"]
            result["source_task"] = row_dict(
                conn.execute(
                    "SELECT * FROM generation_tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
            )
            return result
    except Exception:
        with connect(request.app.state.db_path) as conn:
            conn.execute("DELETE FROM assets WHERE id = ?", (asset_id,))
        (request.app.state.upload_dir / record["stored_name"]).unlink(missing_ok=True)
        raise


@router.post("/projects/{project_id}/generations/{task_id}/assets", status_code=201)
async def save_task_generated_asset(
    project_id: str,
    task_id: str,
    request: Request,
    file: UploadFile = File(...),
    display_name: str | None = Form(default=None),
) -> dict[str, Any]:
    return await save_generated_result(
        request,
        project_id,
        task_id,
        file,
        display_name,
    )


@router.post("/generation-tasks/{task_id}/assets", status_code=201)
@router.post("/generations/{task_id}/assets", status_code=201)
async def save_task_generated_asset_by_task(
    task_id: str,
    request: Request,
    file: UploadFile = File(...),
    display_name: str | None = Form(default=None),
) -> dict[str, Any]:
    with connect(request.app.state.db_path) as conn:
        task = conn.execute(
            "SELECT project_id FROM generation_tasks WHERE id = ?",
            (task_id,),
        ).fetchone()
        if not task:
            raise HTTPException(404, "生成任务不存在")
        project_id = str(task["project_id"])
    return await save_generated_result(
        request,
        project_id,
        task_id,
        file,
        display_name,
    )


@router.post("/projects/{project_id}/assets", status_code=201)
async def upload_or_link_project_asset(
    project_id: str,
    request: Request,
    file: UploadFile | None = File(default=None),
    role: str = Form(default="style"),
    is_locked: bool = Form(default=False),
    sort_order: int = Form(default=0),
    display_name: str | None = Form(default=None),
) -> dict[str, Any]:
    role = normalize_asset_role(role)
    if file is not None:
        with connect(request.app.state.db_path) as conn:
            project_payload(conn, project_id)
        record = await save_upload(request, file)
        if display_name and display_name.strip():
            with connect(request.app.state.db_path) as conn:
                conn.execute(
                    "UPDATE assets SET display_name = ? WHERE id = ?",
                    (display_name.strip()[:160], record["id"]),
                )
            record["display_name"] = display_name.strip()[:160]
        return link_asset(
            request,
            project_id,
            asset_id=record["id"],
            role=role,
            is_locked=is_locked,
            sort_order=sort_order,
        )

    try:
        body = ProjectAssetLinkInput.model_validate(await request.json())
    except Exception as exc:
        raise HTTPException(422, "请上传文件，或提供 asset_id 与 role") from exc
    return link_asset(
        request,
        project_id,
        asset_id=body.asset_id,
        role=body.role,
        is_locked=body.is_locked,
        sort_order=body.sort_order,
    )


@router.patch("/projects/{project_id}/assets/{link_id}")
def update_project_asset(
    project_id: str,
    link_id: str,
    body: ProjectAssetLinkUpdate,
    request: Request,
) -> dict[str, Any]:
    updates = body.model_dump(exclude_none=True)
    with connect(request.app.state.db_path) as conn:
        project_payload(conn, project_id)
        existing = conn.execute(
            "SELECT asset_id FROM project_assets WHERE id = ? AND project_id = ?",
            (link_id, project_id),
        ).fetchone()
        if not existing:
            raise HTTPException(404, "项目资产引用不存在")
        if updates:
            if "is_locked" in updates:
                updates["is_locked"] = int(updates["is_locked"])
            assignments = ", ".join(f"{key} = ?" for key in updates)
            conn.execute(
                f"UPDATE project_assets SET {assignments} WHERE id = ?",
                (*updates.values(), link_id),
            )
            if "role" in updates:
                record_asset_role(conn, str(existing["asset_id"]), str(updates["role"]))
            conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
        row = conn.execute(
            """
            SELECT a.*, pa.id AS link_id, pa.role, pa.is_locked, pa.sort_order,
                pa.created_at AS linked_at
            FROM project_assets pa
            JOIN assets a ON a.id = pa.asset_id
            WHERE pa.id = ?
            """,
            (link_id,),
        ).fetchone()
        result = row_dict(row)
        result["is_locked"] = bool(result["is_locked"])
        result["is_favorite"] = bool(result["is_favorite"])
        result["storage_path"] = result["stored_name"]
        result["file_url"] = f"/api/assets/{result['id']}/file"
        return result


@router.delete("/projects/{project_id}/assets/{link_id}", status_code=204)
def unlink_project_asset(project_id: str, link_id: str, request: Request) -> None:
    with connect(request.app.state.db_path) as conn:
        cursor = conn.execute(
            "DELETE FROM project_assets WHERE id = ? AND project_id = ?",
            (link_id, project_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(404, "项目资产引用不存在")
        conn.execute("DELETE FROM evaluations WHERE project_id = ?", (project_id,))
        conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now_iso(), project_id))
