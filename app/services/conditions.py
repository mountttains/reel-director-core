from __future__ import annotations

from typing import Any


FACT_FIELDS = (
    ("product_name", "产品"),
    ("marketing_goal", "营销目标"),
    ("audience", "目标受众"),
    ("primary_selling_point", "核心卖点"),
    ("call_to_action", "行动引导"),
)
OUTPUT_FIELDS = (
    ("duration_seconds", "时长"),
    ("aspect_ratio", "画幅"),
    ("platform", "发布平台"),
    ("visual_style", "视觉风格"),
)
CONSTRAINT_FIELDS = (
    ("required_elements", "必须出现"),
    ("negative_constraints", "禁止出现"),
    ("tone", "品牌语气"),
)
ASSET_ROLE_LABELS = {
    "product": "商品主体",
    "person": "人物主体",
    "scene": "场景",
    "style": "风格参考",
    "first_frame": "首帧",
    "last_frame": "尾帧",
    "reference_video": "参考视频",
}


def _has_value(value: Any) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    return True


def missing_conditions(project: dict[str, Any]) -> list[dict[str, str]]:
    missing: list[dict[str, str]] = []
    for group, fields in (
        ("fact", FACT_FIELDS),
        ("output", OUTPUT_FIELDS),
    ):
        for key, label in fields:
            if not _has_value(project.get(key)):
                missing.append({"field": key, "label": label, "group": group})
    return missing


def condition_summary(project: dict[str, Any]) -> dict[str, Any]:
    def values(fields: tuple[tuple[str, str], ...]) -> dict[str, Any]:
        return {
            key: project.get(key, "")
            if project.get(key) is not None
            else ""
            for key, _label in fields
        }

    assets_by_role: dict[str, list[dict[str, Any]]] = {
        role: [] for role in ASSET_ROLE_LABELS
    }
    for asset in project.get("assets") or []:
        role = str(asset.get("role") or "")
        assets_by_role.setdefault(role, []).append(
            {
                "link_id": asset.get("link_id"),
                "asset_id": asset.get("id"),
                "name": asset.get(
                    "display_name",
                    asset.get("filename", ""),
                ),
                "is_locked": bool(asset.get("is_locked")),
            }
        )

    missing = missing_conditions(project)
    return {
        "status": "complete" if not missing else "incomplete",
        "missing": missing,
        "facts": values(FACT_FIELDS),
        "output": values(OUTPUT_FIELDS),
        "constraints": values(CONSTRAINT_FIELDS),
        "assets": assets_by_role,
    }
