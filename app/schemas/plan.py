from __future__ import annotations

from pydantic import BaseModel, Field


class ShotInput(BaseModel):
    index: int = Field(ge=1, le=12)
    title: str = Field(min_length=1, max_length=120)
    purpose: str = Field(default="", max_length=300)
    narrative_role: str = Field(default="", max_length=20)
    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(gt=0)
    duration_seconds: float = Field(gt=0)
    visual: str = Field(min_length=1, max_length=1200)
    action: str = Field(min_length=1, max_length=1200)
    framing: str = Field(default="", max_length=120)
    camera: str = Field(default="", max_length=300)
    pacing: str = Field(default="", max_length=120)
    on_screen_text: str = Field(default="", max_length=500)
    transition: str = Field(default="", max_length=300)
    prompt: str = Field(min_length=1, max_length=4000)
    asset_ids: list[str] = Field(default_factory=list, max_length=50)


class PlanUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    summary: str = Field(default="", max_length=1000)
    hook: str = Field(min_length=1, max_length=1000)
    shots: list[ShotInput] = Field(min_length=1, max_length=12)
