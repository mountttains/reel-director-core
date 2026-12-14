from __future__ import annotations

import json
import uuid

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.db import connect, now_iso, row_dict


router = APIRouter(prefix="/api", tags=["prompt-templates"])


class SavedPromptTemplateInput(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    content: str = Field(min_length=1, max_length=50_000)
    summary: str = Field(default="", max_length=600)
    tags: list[str] = Field(default_factory=list, max_length=30)
    source_task_id: str | None = Field(default=None, max_length=100)

    @field_validator("title", "content", "summary", mode="before")
    @classmethod
    def strip_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


@router.get("/prompt-templates")
def list_saved_prompt_templates(request: Request) -> list[dict]:
    with connect(request.app.state.db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM saved_prompt_templates ORDER BY updated_at DESC"
        ).fetchall()
        return [row_dict(row) for row in rows]


@router.post("/prompt-templates", status_code=201)
def create_saved_prompt_template(
    payload: SavedPromptTemplateInput,
    request: Request,
) -> dict:
    template_id = uuid.uuid4().hex
    created = now_iso()
    with connect(request.app.state.db_path) as conn:
        conn.execute(
            """
            INSERT INTO saved_prompt_templates (
                id, title, content, summary, tags_json, source_task_id,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                template_id,
                payload.title,
                payload.content,
                payload.summary,
                json.dumps(payload.tags, ensure_ascii=False),
                payload.source_task_id,
                created,
                created,
            ),
        )
        return row_dict(
            conn.execute(
                "SELECT * FROM saved_prompt_templates WHERE id = ?",
                (template_id,),
            ).fetchone()
        )


@router.delete("/prompt-templates/{template_id}", status_code=204)
def delete_saved_prompt_template(template_id: str, request: Request) -> None:
    with connect(request.app.state.db_path) as conn:
        deleted = conn.execute(
            "DELETE FROM saved_prompt_templates WHERE id = ?",
            (template_id,),
        ).rowcount
        if not deleted:
            raise HTTPException(404, "我的模板不存在")
