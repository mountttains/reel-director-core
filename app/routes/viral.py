from __future__ import annotations

import json
import uuid
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.db import connect, now_iso, row_dict


router = APIRouter(prefix="/api", tags=["viral"])


class ViralTemplateInput(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    source_asset_id: str | None = Field(default=None, max_length=64)
    status: Literal["draft", "confirmed"] = "confirmed"
    hook: str = Field(default="", max_length=1200)
    structure: str = Field(default="", max_length=2000)
    rhythm: str = Field(default="", max_length=1200)
    visual_proof: str = Field(default="", max_length=2000)
    copy_pattern: str = Field(default="", max_length=1200)
    call_to_action: str = Field(default="", max_length=500)
    keep_items: list[str] = Field(default_factory=list, max_length=30)
    change_items: list[str] = Field(default_factory=list, max_length=30)
    applicable_boundaries: str = Field(default="", max_length=1500)
    reference_asset_ids: list[str] = Field(default_factory=list, max_length=30)

    @field_validator(
        "title",
        "hook",
        "structure",
        "rhythm",
        "visual_proof",
        "copy_pattern",
        "call_to_action",
        "applicable_boundaries",
        mode="before",
    )
    @classmethod
    def strip_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


def _payload(row: object) -> dict:
    item = row_dict(row)
    template = item.get("template")
    item["template"] = template if isinstance(template, dict) else {}
    return item


def _validate_source(conn, source_asset_id: str | None) -> None:
    if not source_asset_id:
        return
    if not conn.execute("SELECT 1 FROM assets WHERE id = ?", (source_asset_id,)).fetchone():
        raise HTTPException(422, "爆款源素材不存在")


@router.get("/viral-templates")
def list_viral_templates(request: Request) -> list[dict]:
    with connect(request.app.state.db_path) as conn:
        rows = conn.execute(
            """
            SELECT vt.*, a.display_name AS source_asset_name,
                   a.file_url AS source_asset_url,
                   '/api/assets/' || a.id || '/file' AS source_file_url
            FROM viral_templates vt
            LEFT JOIN (
                SELECT id, display_name, filename, '/api/assets/' || id || '/file' AS file_url
                FROM assets
            ) a ON a.id = vt.source_asset_id
            ORDER BY vt.updated_at DESC
            """
        ).fetchall()
        return [_payload(row) for row in rows]


@router.post("/viral-templates", status_code=201)
def create_viral_template(payload: ViralTemplateInput, request: Request) -> dict:
    template_id = uuid.uuid4().hex
    created = now_iso()
    template = payload.model_dump(
        exclude={"title", "source_asset_id", "status"},
        mode="json",
    )
    with connect(request.app.state.db_path) as conn:
        _validate_source(conn, payload.source_asset_id)
        conn.execute(
            """
            INSERT INTO viral_templates (
                id, title, source_asset_id, status, template_json,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                template_id,
                payload.title,
                payload.source_asset_id,
                payload.status,
                json.dumps(template, ensure_ascii=False),
                created,
                created,
            ),
        )
        row = conn.execute(
            "SELECT *, NULL AS source_asset_name, NULL AS source_file_url "
            "FROM viral_templates WHERE id = ?",
            (template_id,),
        ).fetchone()
        return _payload(row)


@router.get("/viral-templates/{template_id}")
def get_viral_template(template_id: str, request: Request) -> dict:
    with connect(request.app.state.db_path) as conn:
        row = conn.execute(
            """
            SELECT vt.*, a.display_name AS source_asset_name,
                   '/api/assets/' || a.id || '/file' AS source_file_url
            FROM viral_templates vt
            LEFT JOIN assets a ON a.id = vt.source_asset_id
            WHERE vt.id = ?
            """,
            (template_id,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "爆款模板不存在")
        return _payload(row)


@router.delete("/viral-templates/{template_id}", status_code=204)
def delete_viral_template(template_id: str, request: Request) -> None:
    with connect(request.app.state.db_path) as conn:
        deleted = conn.execute(
            "DELETE FROM viral_templates WHERE id = ?",
            (template_id,),
        ).rowcount
        if not deleted:
            raise HTTPException(404, "爆款模板不存在")
