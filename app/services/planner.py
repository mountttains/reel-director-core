from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CreativePattern:
    arc: str
    hook: str
    shot_titles: tuple[str, ...]
    shot_purposes: tuple[str, ...]


def _select_pattern(goal: str) -> CreativePattern:
    value = goal.lower()
    if any(word in value for word in ("转化", "购买", "下单", "促销", "线索")):
        return CreativePattern(
            arc="痛点触发 → 产品解法 → 卖点证明 → 行动引导",
            hook="先用目标人群熟悉的问题场景制造代入感，再给出产品解法。",
            shot_titles=("问题场景", "产品出场", "卖点证明", "行动引导"),
            shot_purposes=("建立痛点与观看动机", "引出产品并保持主体清晰", "证明核心卖点和使用价值", "收束信息并给出下一步行动"),
        )
    if any(word in value for word in ("发布", "种草", "认知", "传播")):
        return CreativePattern(
            arc="视觉吸引 → 场景植入 → 价值表达 → 品牌记忆",
            hook="用高识别度的产品细节或生活场景在前三秒建立视觉记忆。",
            shot_titles=("视觉钩子", "场景植入", "价值表达", "品牌收束"),
            shot_purposes=("快速抓住注意力", "把产品放入真实使用语境", "清晰表达产品价值", "形成品牌与行动记忆"),
        )
    return CreativePattern(
        arc="需求提出 → 功能展示 → 效果说明 → 总结引导",
        hook="用一个明确需求或问题开启叙事，让产品信息有清晰的进入理由。",
        shot_titles=("需求提出", "功能展示", "细节证明", "总结引导"),
        shot_purposes=("说明观看价值", "展示产品如何被使用", "突出关键细节与可信依据", "完成信息总结和行动引导"),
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


def _assets_for_shot(
    assets: list[dict[str, Any]],
    index: int,
    count: int,
) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    for asset in assets:
        role = asset.get("role")
        if role == "first_frame" and index != 1:
            continue
        if role == "last_frame" and index != count:
            continue
        selected.append(asset)
    return selected


def _analysis_reference(asset: dict[str, Any]) -> str:
    analysis = asset.get("analysis")
    if not isinstance(analysis, dict):
        return "视觉条件未确认"
    parts: list[str] = []
    if analysis.get("summary"):
        parts.append(str(analysis["summary"]).strip())
    for key, label in (
        ("identity_attributes", "身份"),
        ("appearance_attributes", "外观"),
        ("scene_attributes", "场景"),
        ("style_attributes", "风格"),
        ("must_preserve", "必须保持"),
        ("excluded_features", "禁止变化"),
    ):
        values = [
            str(value).strip()
            for value in analysis.get(key) or []
            if str(value).strip()
        ]
        if values:
            parts.append(f"{label}：{'、'.join(values)}")
    status = "已确认" if analysis.get("status") == "confirmed" else "待确认"
    version = analysis.get("version")
    prefix = f"视觉条件v{version}（{status}）" if version else f"视觉条件（{status}）"
    return f"{prefix} {'；'.join(parts)}" if parts else prefix


def _prompt_for_shot(
    project: dict[str, Any],
    shot: dict[str, Any],
    assets: list[dict[str, Any]],
) -> str:
    if assets:
        references = "；".join(
            f"{ASSET_ROLE_LABELS.get(str(asset.get('role')), '参考资产')}"
            f"[{asset.get('id', '')}] {asset.get('display_name') or asset.get('filename') or '未命名资产'}"
            f"{'（锁定）' if asset.get('is_locked') else ''}"
            f"，{_analysis_reference(asset)}"
            for asset in assets
        )
        reference = (
            f"参考资产：{references}。仅使用已确认的视觉事实，不复制未确认的信息。"
        )
    else:
        reference = "以文字条件为准。"
    required = project.get("required_elements") or "无额外必选信息"
    negative = project.get("negative_constraints") or "无额外禁止表达"
    style = project.get("visual_style") or "未指定视觉风格"
    return (
        f"{shot['visual']}；{shot['action']}。"
        f"镜头：{shot['camera']}；节奏：{shot['pacing']}。"
        f"视觉风格：{style}。必须满足：{required}。禁止：{negative}。{reference}"
    )


def build_plan(project: dict[str, Any], assets: list[dict[str, Any]]) -> dict[str, Any]:
    pattern = _select_pattern(str(project.get("marketing_goal") or ""))
    duration = max(3.0, float(project.get("duration_seconds") or 15))
    count = max(3, min(6, round(duration / 4)))
    titles = list(pattern.shot_titles)
    purposes = list(pattern.shot_purposes)
    while len(titles) < count:
        titles.insert(-1, "细节特写")
        purposes.insert(-1, "补充产品细节并维持镜头节奏")
    titles = titles[:count]
    purposes = purposes[:count]

    base = duration / count
    shots: list[dict[str, Any]] = []
    cursor = 0.0
    product = project.get("product_name") or "产品"
    for index, (title, purpose) in enumerate(zip(titles, purposes), start=1):
        end = duration if index == count else round(cursor + base, 2)
        is_hook = index == 1
        is_cta = index == count
        narrative_role = "hook" if is_hook else "cta" if is_cta else "value"
        visual = (
            f"以{product}为核心主体，呈现与前序镜头连续的高质量商业画面"
            if not is_hook
            else f"用清晰的视觉信号呈现{project.get('audience') or '目标受众'}熟悉的问题或期待"
        )
        if str(project.get("required_elements") or "").strip():
            visual += f"；画面必须呈现：{project['required_elements']}"
        action = (
            f"展示{project.get('primary_selling_point') or '核心卖点'}，保持主体外观稳定"
            if 1 < index < count
            else ("快速建立注意力与情绪钩子" if is_hook else f"完成“{project.get('call_to_action') or '了解产品'}”的行动引导")
        )
        camera = "快速推进与主体特写" if is_hook else ("稳定中景" if is_cta else "平稳推进并保持主体居中")
        pacing = "紧凑" if is_hook else ("留出信息停留" if is_cta else "中等")
        shot = {
            "index": index,
            "title": title,
            "purpose": purpose,
            "narrative_role": narrative_role,
            "start_seconds": round(cursor, 2),
            "end_seconds": end,
            "duration_seconds": round(end - cursor, 2),
            "visual": visual,
            "action": action,
            "framing": "近景" if is_hook else ("中景" if is_cta else "中近景"),
            "camera": camera,
            "pacing": pacing,
            "on_screen_text": (
                f"{project.get('primary_selling_point') or product}"
                if index in {2, max(2, count - 1)}
                else (project.get("call_to_action") or product if index == count else "")
            ),
            "transition": "直切" if index == 1 else "动作或构图连续转场",
        }
        shot_assets = _assets_for_shot(assets, index, count)
        shot["asset_ids"] = [asset["id"] for asset in shot_assets]
        shot["prompt"] = _prompt_for_shot(project, shot, shot_assets)
        shots.append(shot)
        cursor = end

    prompt = "\n".join(
        f"镜头{shot['index']}（{shot['start_seconds']:.1f}-{shot['end_seconds']:.1f}s）：{shot['prompt']}"
        for shot in shots
    )
    tone = str(project.get("tone") or "").strip()
    tone_clause = f"以{tone}的表达" if tone else "使用简报中已确认的表达条件"
    return {
        "schema_version": "reel-director.plan.v1",
        "title": f"{product}｜{project.get('marketing_goal') or '营销短视频'}",
        "summary": (
            f"面向{project.get('audience') or '目标受众'}，{tone_clause}"
            f"完成{project.get('marketing_goal') or '产品传播'}。"
        ),
        "hook": pattern.hook,
        "narrative_arc": pattern.arc,
        "shots": shots,
        "prompt": prompt,
        "conditions": {
            "product_name": product,
            "audience": project.get("audience") or "",
            "tone": project.get("tone") or "",
            "selling_point": project.get("primary_selling_point") or "",
            "call_to_action": project.get("call_to_action") or "",
            "duration_seconds": duration,
            "aspect_ratio": project.get("aspect_ratio") or "9:16",
            "platform": project.get("platform") or "",
            "visual_style": project.get("visual_style") or "",
            "required_elements": project.get("required_elements") or "",
            "negative_constraints": project.get("negative_constraints") or "",
        },
        "planner": "local-rule-v1",
    }
