from __future__ import annotations

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.asset import ProjectAssetLinkInput


class ProjectInput(BaseModel):
    title: str = Field(max_length=120)
    product_name: str = Field(max_length=120)
    marketing_goal: str = Field(max_length=300)
    audience: str = Field(max_length=200)
    tone: str = Field(default="", max_length=120)
    primary_selling_point: str = Field(max_length=500)
    call_to_action: str = Field(max_length=200)
    duration_seconds: int = Field(default=20, ge=3, le=60)
    aspect_ratio: str = Field(
        default="9:16",
        pattern=r"^(9:16|16:9|1:1|4:3|3:4|21:9|2:3|3:2)$",
    )
    platform: str = Field(default="", max_length=120)
    visual_style: str = Field(default="", max_length=300)
    required_elements: str = Field(default="", max_length=1000)
    negative_constraints: str = Field(default="", max_length=1000)
    asset_links: list[ProjectAssetLinkInput] = Field(default_factory=list, max_length=50)

    @field_validator(
        "title",
        "product_name",
        "marketing_goal",
        "audience",
        "tone",
        "primary_selling_point",
        "call_to_action",
        "platform",
        "visual_style",
        "required_elements",
        "negative_constraints",
        mode="before",
    )
    @classmethod
    def strip_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_required_conditions(self) -> "ProjectInput":
        missing = [
            label
            for key, label in (
                ("title", "项目名称"),
                ("product_name", "产品"),
                ("marketing_goal", "营销目标"),
                ("audience", "目标受众"),
                ("primary_selling_point", "核心卖点"),
                ("call_to_action", "行动引导"),
                ("platform", "发布平台"),
                ("visual_style", "视觉风格"),
            )
            if not str(getattr(self, key) or "").strip()
        ]
        if missing:
            raise ValueError(f"请补全创建项目所需条件：{'、'.join(missing)}")
        link_keys = [(link.asset_id, link.role) for link in self.asset_links]
        if len(link_keys) != len(set(link_keys)):
            raise ValueError("同一参考资产不能重复使用相同用途")
        return self


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    product_name: str | None = Field(default=None, min_length=1, max_length=120)
    marketing_goal: str | None = Field(default=None, min_length=1, max_length=300)
    audience: str | None = Field(default=None, min_length=1, max_length=200)
    tone: str | None = Field(default=None, max_length=120)
    primary_selling_point: str | None = Field(default=None, min_length=1, max_length=500)
    call_to_action: str | None = Field(default=None, min_length=1, max_length=200)
    duration_seconds: int | None = Field(default=None, ge=3, le=60)
    aspect_ratio: str | None = Field(
        default=None,
        pattern=r"^(9:16|16:9|1:1|4:3|3:4|21:9|2:3|3:2)$",
    )
    platform: str | None = Field(default=None, max_length=120)
    visual_style: str | None = Field(default=None, max_length=300)
    required_elements: str | None = Field(default=None, max_length=1000)
    negative_constraints: str | None = Field(default=None, max_length=1000)
