from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from app.services.conditions import missing_conditions


EVALUATOR_ID = "deterministic-rule-v2"
RULESET_VERSION = "2.0.0"
STATUS_WEIGHTS = {"pass": 1.0, "warn": 0.5, "fail": 0.0}
PROJECT_FINGERPRINT_FIELDS = (
    "product_name",
    "marketing_goal",
    "audience",
    "tone",
    "primary_selling_point",
    "call_to_action",
    "duration_seconds",
    "aspect_ratio",
    "platform",
    "visual_style",
    "required_elements",
    "negative_constraints",
)
SHOT_FINGERPRINT_FIELDS = (
    "index",
    "title",
    "purpose",
    "narrative_role",
    "start_seconds",
    "end_seconds",
    "duration_seconds",
    "visual",
    "action",
    "framing",
    "camera",
    "pacing",
    "on_screen_text",
    "transition",
    "prompt",
    "asset_ids",
)
PROMPT_DIRECTION_TERMS = (
    "镜头",
    "画面",
    "景别",
    "近景",
    "中景",
    "远景",
    "特写",
    "推进",
    "拉远",
    "横移",
    "跟拍",
    "摇镜",
    "俯拍",
    "仰拍",
    "camera",
    "shot",
)
PROMPT_PLACEHOLDER_PATTERN = re.compile(
    r"\b(?:TODO|TBD|FIXME|PLACEHOLDER)\b|待补充|待填写|请补充|占位符?",
    re.IGNORECASE,
)
NEGATION_MARKERS = ("禁止", "不得", "避免", "不要", "不出现", "不能", "勿")
POST_GENERATION_METRICS = (
    ("product_appearance", "商品外观一致性"),
    ("person_identity", "人物身份一致性"),
    ("scene_continuity", "场景连续性"),
    ("subtitle_alignment", "字幕与画面一致性"),
    ("reference_visual_similarity", "与参考素材的视觉相似度"),
)


def _check(
    *,
    check_id: str,
    label: str,
    status: str,
    detail: str,
    evidence: list[str],
    shot_indexes: list[int] | None = None,
    asset_ids: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "id": check_id,
        "label": label,
        "status": status,
        "severity": (
            "blocking" if status == "fail" else "warning" if status == "warn" else "info"
        ),
        "detail": detail,
        "evidence": evidence,
        "shot_indexes": sorted(
            {int(index) for index in (shot_indexes or []) if int(index) > 0}
        ),
        "asset_ids": sorted({str(asset_id) for asset_id in (asset_ids or []) if asset_id}),
    }


def _terms(value: Any) -> list[str]:
    terms = [
        term.strip()
        for term in re.split(r"[、，,；;。\n]+|(?:以及|和|与)", str(value or ""))
        if len(term.strip()) >= 2
    ]
    return list(dict.fromkeys(terms))


def _shot_index(shot: dict[str, Any], position: int) -> int:
    try:
        index = int(shot.get("index") or 0)
    except (TypeError, ValueError):
        index = 0
    return index if index > 0 else position + 1


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _narrative_role(shot: dict[str, Any], position: int, count: int) -> str:
    role = str(shot.get("narrative_role") or "")
    if role in {"hook", "value", "cta"}:
        return role
    return "hook" if position == 0 else "cta" if position == count - 1 else "value"


def _shot_execution_text(shot: dict[str, Any]) -> str:
    return "；".join(
        str(shot.get(key) or "")
        for key in (
            "title",
            "visual",
            "action",
            "framing",
            "camera",
            "on_screen_text",
            "transition",
            "prompt",
        )
    )


def _forbidden_hits(text: str, forbidden_terms: list[str]) -> list[str]:
    clauses = re.split(r"[。；;\n]+", text)
    hits: list[str] = []
    for term in forbidden_terms:
        for clause in clauses:
            cursor = clause.find(term)
            while cursor >= 0:
                prefix = clause[max(0, cursor - 12) : cursor]
                if not any(marker in prefix for marker in NEGATION_MARKERS):
                    hits.append(term)
                    break
                cursor = clause.find(term, cursor + len(term))
            if term in hits:
                break
    return hits


def _fingerprint(
    project: dict[str, Any],
    assets: list[dict[str, Any]],
    plan: dict[str, Any],
) -> str:
    payload = {
        "conditions": {
            key: project.get(key, "")
            for key in PROJECT_FINGERPRINT_FIELDS
        },
        "assets": sorted(
            (
                {
                    "id": str(asset.get("id") or ""),
                    "role": str(asset.get("role") or ""),
                    "is_locked": bool(asset.get("is_locked")),
                    "display_name": str(asset.get("display_name") or ""),
                    "filename": str(asset.get("filename") or ""),
                }
                for asset in assets
            ),
            key=lambda item: item["id"],
        ),
        "plan": {
            "plan_version": plan.get("plan_version"),
            "title": plan.get("title", ""),
            "summary": plan.get("summary", ""),
            "hook": plan.get("hook", ""),
            "shots": [
                {key: shot.get(key, "") for key in SHOT_FINGERPRINT_FIELDS}
                for shot in plan.get("shots") or []
            ],
        },
    }
    encoded = json.dumps(
        payload,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _post_generation_placeholder() -> dict[str, Any]:
    return {
        "status": "unavailable",
        "reason": "当前没有与本方案关联且可复核的已生成视频。",
        "metrics": {
            metric_id: "unavailable"
            for metric_id, _label in POST_GENERATION_METRICS
        },
        "metric_labels": {
            metric_id: label
            for metric_id, label in POST_GENERATION_METRICS
        },
    }


def evaluate_plan(
    project: dict[str, Any],
    assets: list[dict[str, Any]],
    plan: dict[str, Any],
) -> dict[str, Any]:
    shots = plan.get("shots") or []
    duration = _number(project.get("duration_seconds"))
    all_shot_indexes = [
        _shot_index(shot, position)
        for position, shot in enumerate(shots)
    ]
    missing = missing_conditions(project)

    condition_issues = [
        f"{item['label']}（{item['field']}）：未填写"
        for item in missing
    ]
    checks: list[dict[str, Any]] = [
        _check(
            check_id="conditions",
            label="条件完整度",
            status="fail" if missing else "pass",
            detail=(
                "营销事实与输出规格完整。"
                if not missing
                else f"缺少 {len(missing)} 项生成条件："
                f"{'、'.join(item['label'] for item in missing)}。"
            ),
            evidence=condition_issues
            or [
                "产品、营销目标、目标受众、核心卖点与行动引导均已填写",
                "时长、画幅、发布平台与视觉风格均已填写",
            ],
            shot_indexes=all_shot_indexes if missing else [],
        )
    ]

    narrative_issues: list[str] = []
    narrative_shots: list[int] = []
    hook = str(plan.get("hook") or "").strip()
    if not hook:
        narrative_issues.append("缺少开场 Hook。")
    if len(shots) < 3:
        narrative_issues.append(
            f"当前仅 {len(shots)} 个镜头，无法完成基本叙事分工。"
        )
    for position, shot in enumerate(shots):
        index = _shot_index(shot, position)
        if not str(shot.get("purpose") or "").strip():
            narrative_issues.append(f"镜头{index}缺少叙事职责。")
            narrative_shots.append(index)
    roles = {
        _narrative_role(shot, position, len(shots))
        for position, shot in enumerate(shots)
    }
    for role, label in (
        ("hook", "Hook"),
        ("value", "价值证明"),
        ("cta", "行动引导"),
    ):
        if shots and role not in roles:
            narrative_issues.append(f"没有对应{label}的镜头。")
    if narrative_issues and not narrative_shots:
        narrative_shots = all_shot_indexes
    checks.append(
        _check(
            check_id="narrative",
            label="叙事结构完整性",
            status="fail" if narrative_issues else "pass",
            detail=(
                f"Hook、价值证明与行动引导由 {len(shots)} 个镜头承接。"
                if not narrative_issues
                else "；".join(narrative_issues)
            ),
            evidence=[
                f"Hook：{hook or '未填写'}",
                f"镜头数：{len(shots)}",
                *narrative_issues,
            ],
            shot_indexes=narrative_shots,
        )
    )

    duration_issues: list[str] = []
    duration_shots: list[int] = []
    cursor = 0.0
    for position, shot in enumerate(shots):
        index = _shot_index(shot, position)
        start = _number(shot.get("start_seconds"))
        end = _number(shot.get("end_seconds"))
        declared = _number(shot.get("duration_seconds"))
        if abs(start - cursor) > 0.05:
            duration_issues.append(
                f"镜头{index}开始于 {start:g} 秒，前序结束于 {cursor:g} 秒。"
            )
            duration_shots.append(index)
        if abs((end - start) - declared) > 0.05:
            duration_issues.append(
                f"镜头{index}声明 {declared:g} 秒，区间实际为 {end - start:g} 秒。"
            )
            if index not in duration_shots:
                duration_shots.append(index)
        cursor = end
    if not shots or abs(cursor - duration) > 0.05:
        duration_issues.append(
            f"分镜覆盖 0—{cursor:g} 秒，目标时长为 {duration:g} 秒。"
        )
    checks.append(
        _check(
            check_id="duration",
            label="镜头时长覆盖",
            status="fail" if duration_issues else "pass",
            detail=(
                f"镜头连续覆盖 0—{duration:g} 秒，起止区间与声明时长一致。"
                if not duration_issues
                else "；".join(duration_issues)
            ),
            evidence=[
                f"目标时长：{duration:g} 秒",
                f"分镜覆盖：0—{cursor:g} 秒" if shots else "尚无镜头",
                *duration_issues,
            ],
            shot_indexes=duration_shots,
        )
    )

    prompt_issues: list[str] = []
    prompt_warnings: list[str] = []
    prompt_shots: list[int] = []
    prompt_evidence: list[str] = []
    project_context_terms = [
        term
        for term in (
            str(project.get("product_name") or "").strip(),
            str(project.get("audience") or "").strip(),
            str(project.get("primary_selling_point") or "").strip(),
            str(project.get("visual_style") or "").strip(),
            *_terms(project.get("required_elements")),
            *(
                str(asset.get("display_name") or asset.get("filename") or "").strip()
                for asset in assets
            ),
        )
        if term
    ]
    for position, shot in enumerate(shots):
        index = _shot_index(shot, position)
        prompt = str(shot.get("prompt") or "").strip()
        if not prompt:
            prompt_issues.append(f"镜头{index}提示词为空。")
            prompt_shots.append(index)
            prompt_evidence.append(f"镜头{index}：生成提示词为空")
            continue
        placeholders = sorted(
            {match.group(0) for match in PROMPT_PLACEHOLDER_PATTERN.finditer(prompt)}
        )
        if placeholders:
            prompt_issues.append(
                f"镜头{index}提示词含未解析占位符：{'、'.join(placeholders)}。"
            )
            prompt_shots.append(index)
            prompt_evidence.append(
                f"镜头{index}：未解析占位符 {'、'.join(placeholders)}"
            )
            continue

        compact_length = len(re.sub(r"\s+", "", prompt))
        has_direction = any(term in prompt for term in PROMPT_DIRECTION_TERMS)
        has_project_context = not project_context_terms or any(
            term in prompt for term in project_context_terms
        )
        shot_warnings: list[str] = []
        if compact_length < 20:
            shot_warnings.append(f"仅 {compact_length} 个有效字符")
        if not has_direction:
            shot_warnings.append("缺少镜头、景别或运镜等技术指令")
        if not has_project_context:
            shot_warnings.append("未包含项目条件或参考资产")
        if shot_warnings:
            prompt_warnings.append(
                f"镜头{index}：{'；'.join(shot_warnings)}。"
            )
            prompt_shots.append(index)
            prompt_evidence.append(
                f"镜头{index}：{'；'.join(shot_warnings)}"
            )
        else:
            prompt_evidence.append(
                f"镜头{index}：{compact_length} 个有效字符，含技术指令与项目依据"
            )
    prompt_status = "fail" if prompt_issues else "warn" if prompt_warnings else "pass"
    checks.append(
        _check(
            check_id="prompt",
            label="提示词可执行性",
            status=prompt_status,
            detail=(
                f"{len(prompt_issues)} 个镜头提示词不可执行；"
                f"{len(prompt_warnings)} 个镜头提示词信息不足。"
                if prompt_issues
                else f"{len(prompt_warnings)} 个镜头提示词信息不足，建议补充技术指令。"
                if prompt_warnings
                else "每个镜头提示词均非空，包含可定位的画面指令和项目依据。"
            ),
            evidence=[*prompt_issues, *prompt_warnings]
            if prompt_issues or prompt_warnings
            else prompt_evidence,
            shot_indexes=prompt_shots,
        )
    )

    linked_asset_ids = {
        str(asset["id"])
        for asset in assets
        if asset.get("id")
    }
    assets_by_id = {
        str(asset["id"]): asset
        for asset in assets
        if asset.get("id")
    }
    planned_asset_ids = {
        str(asset_id)
        for shot in shots
        for asset_id in shot.get("asset_ids") or []
        if asset_id
    }
    invalid_asset_refs: dict[int, list[str]] = {}
    anchored_shots: dict[str, list[int]] = {
        asset_id: []
        for asset_id in linked_asset_ids
    }
    for position, shot in enumerate(shots):
        index = _shot_index(shot, position)
        for asset_id in shot.get("asset_ids") or []:
            normalized = str(asset_id)
            if not normalized:
                continue
            if normalized in linked_asset_ids:
                anchored_shots[normalized].append(index)
            else:
                invalid_asset_refs.setdefault(index, []).append(normalized)
    unanchored_asset_ids = sorted(linked_asset_ids - planned_asset_ids)
    unanchored_locked_ids = sorted(
        asset_id
        for asset_id in unanchored_asset_ids
        if bool(assets_by_id[asset_id].get("is_locked"))
    )
    invalid_asset_ids = sorted(
        {
            asset_id
            for asset_ids in invalid_asset_refs.values()
            for asset_id in asset_ids
        }
    )
    asset_status = (
        "warn"
        if not assets
        else "fail"
        if unanchored_locked_ids or invalid_asset_refs
        else "warn"
        if unanchored_asset_ids
        else "pass"
    )
    asset_evidence: list[str] = []
    if not assets:
        asset_evidence.append("项目没有引用参考资产，当前生成条件仅包含文字。")
    for asset in assets:
        asset_id = str(asset.get("id"))
        name = asset.get("display_name") or asset.get("filename") or asset_id
        role = asset.get("role") or "未标注用途"
        lock_state = "锁定" if asset.get("is_locked") else "未锁定"
        targets = "、".join(
            str(index)
            for index in sorted(set(anchored_shots.get(asset_id, [])))
        )
        anchor_state = f"已锚定到镜头 {targets}" if targets else "未进入任何镜头"
        asset_evidence.append(f"{name}（{role}，{lock_state}）：{anchor_state}")
    for index, asset_ids in sorted(invalid_asset_refs.items()):
        asset_evidence.append(
            f"镜头{index}：引用不存在的资产 {'、'.join(sorted(set(asset_ids)))}"
        )
    checks.append(
        _check(
            check_id="assets",
            label="资产锚定",
            status=asset_status,
            detail=(
                "项目未引用参考资产，当前生成条件仅为文字。"
                if not assets
                else f"{len(invalid_asset_refs)} 个镜头引用不存在的资产；"
                f"{len(unanchored_locked_ids)} 个锁定资产未锚定；"
                f"{len(unanchored_asset_ids)} 个项目资产未进入镜头。"
                if invalid_asset_refs or unanchored_asset_ids
                else f"{len(assets)} 个引用资产均已锚定到镜头。"
            ),
            evidence=asset_evidence,
            shot_indexes=list(invalid_asset_refs),
            asset_ids=[*unanchored_asset_ids, *invalid_asset_ids],
        )
    )

    required_terms = _terms(project.get("required_elements"))
    forbidden_terms = _terms(project.get("negative_constraints"))
    all_execution_text = " ".join(_shot_execution_text(shot) for shot in shots)
    missing_required = [
        term
        for term in required_terms
        if term not in all_execution_text
    ]
    overlapping_terms = sorted(set(required_terms) & set(forbidden_terms))
    conflict_by_shot: dict[int, list[str]] = {}
    for position, shot in enumerate(shots):
        index = _shot_index(shot, position)
        matched = _forbidden_hits(_shot_execution_text(shot), forbidden_terms)
        if matched:
            conflict_by_shot[index] = matched
    constraint_issues: list[str] = []
    if missing_required:
        constraint_issues.append(
            f"必选内容未出现在任何镜头：{'、'.join(missing_required)}。"
        )
    if overlapping_terms:
        constraint_issues.append(
            f"同一条件同时被设为必选和禁止：{'、'.join(overlapping_terms)}。"
        )
    constraint_issues.extend(
        f"镜头{index}执行描述命中禁止项：{'、'.join(terms)}。"
        for index, terms in sorted(conflict_by_shot.items())
    )
    constraint_shots = set(conflict_by_shot)
    if (missing_required or overlapping_terms) and not constraint_shots:
        constraint_shots = set(all_shot_indexes)
    checks.append(
        _check(
            check_id="constraints",
            label="必选信息和禁止项冲突",
            status="fail"
            if missing_required or overlapping_terms or conflict_by_shot
            else "pass",
            detail="；".join(constraint_issues)
            if constraint_issues
            else "必选信息已被镜头内容覆盖，未发现禁止项被执行。",
            evidence=[
                f"必选：{project.get('required_elements') or '未设置'}",
                f"禁止：{project.get('negative_constraints') or '未设置'}",
                *(
                    constraint_issues
                    or ["必选项均出现在镜头执行文本中，未发现禁止项冲突"]
                ),
            ],
            shot_indexes=list(constraint_shots),
        )
    )

    passed = sum(item["status"] == "pass" for item in checks)
    warnings = sum(item["status"] == "warn" for item in checks)
    failed = len(checks) - passed - warnings
    raw_score = (
        100
        * sum(STATUS_WEIGHTS[item["status"]] for item in checks)
        / len(checks)
    )
    score = round(raw_score)
    verdict = (
        "ready"
        if passed == len(checks)
        else "review"
        if not failed
        else "blocked"
    )
    weight_percent = 100 / len(checks)
    score_breakdown = [
        {
            "id": item["id"],
            "label": item["label"],
            "status": item["status"],
            "status_weight": STATUS_WEIGHTS[item["status"]],
            "weight_percent": round(weight_percent, 6),
            "points": round(weight_percent * STATUS_WEIGHTS[item["status"]], 6),
        }
        for item in checks
    ]
    return {
        "score": score,
        "verdict": verdict,
        "checks": checks,
        "summary": (
            "规则检查全部通过，可提交生成任务；该结果不评价真实视频的视觉质量。"
            if verdict == "ready"
            else "存在需要人工确认的规则项，请按检查依据调整。"
            if verdict == "review"
            else "存在阻断项，请先按镜头或资产依据修复。"
        ),
        "score_breakdown": score_breakdown,
        "basis": {
            "evaluator": EVALUATOR_ID,
            "ruleset_version": RULESET_VERSION,
            "input_sha256": _fingerprint(project, assets, plan),
            "check_count": len(checks),
            "status_weights": STATUS_WEIGHTS,
            "score_formula": "100 × Σ检查项权重 ÷ 检查项数；通过=1，待确认=0.5，失败=0",
            "raw_score": round(raw_score, 6),
            "score_rounding": "四舍五入到整数",
            "score_meaning": "基于生成前规则检查的等权得分，不代表生成后的视觉一致性。",
            "checks": [item["id"] for item in checks],
        },
        "post_generation": _post_generation_placeholder(),
    }
