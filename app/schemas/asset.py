from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator


AssetRole = Literal[
    "product",
    "person",
    "scene",
    "style",
    "first_frame",
    "last_frame",
    "reference_video",
    "generated_film",
]


class AssetUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    asset_type: Literal["image", "video", "audio", "text", "file"] | None = None
    is_favorite: bool | None = None


class ProjectAssetLinkInput(BaseModel):
    asset_id: str = Field(min_length=1, max_length=64)
    role: AssetRole = "style"
    is_locked: bool = False
    sort_order: int = Field(default=0, ge=0, le=10000)

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value: object) -> object:
        aliases = {
            "generated": "generated_film",
            "generated_result": "generated_film",
            "generated_video": "generated_film",
            "output": "generated_film",
            "style_reference": "style",
        }
        return aliases.get(str(value), value)


class ProjectAssetLinkUpdate(BaseModel):
    role: AssetRole | None = None
    is_locked: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=10000)

    @field_validator("role", mode="before")
    @classmethod
    def normalize_role(cls, value: object) -> object:
        aliases = {
            "generated": "generated_film",
            "generated_result": "generated_film",
            "generated_video": "generated_film",
            "output": "generated_film",
            "style_reference": "style",
        }
        return aliases.get(str(value), value)


class AssetAnalysisInput(BaseModel):
    status: Literal["draft", "confirmed"] = "draft"
    summary: str = Field(min_length=1, max_length=2000)
    identity_attributes: list[str] = Field(default_factory=list, max_length=30)
    appearance_attributes: list[str] = Field(default_factory=list, max_length=30)
    scene_attributes: list[str] = Field(default_factory=list, max_length=30)
    style_attributes: list[str] = Field(default_factory=list, max_length=30)
    must_preserve: list[str] = Field(default_factory=list, max_length=30)
    excluded_features: list[str] = Field(default_factory=list, max_length=30)

    @field_validator(
        "identity_attributes",
        "appearance_attributes",
        "scene_attributes",
        "style_attributes",
        "must_preserve",
        "excluded_features",
        mode="before",
    )
    @classmethod
    def normalize_attributes(cls, value: object) -> object:
        if value is None:
            return []
        if isinstance(value, str):
            value = value.replace("；", "\n").replace(";", "\n").splitlines()
        if not isinstance(value, list):
            return value
        normalized: list[str] = []
        for item in value:
            text = str(item).strip()
            if text and text not in normalized:
                normalized.append(text[:240])
        return normalized

    @field_validator("summary", mode="before")
    @classmethod
    def normalize_summary(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value
