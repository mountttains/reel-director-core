from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from app.schemas.asset import AssetAnalysisInput


@dataclass(frozen=True)
class VisionConfig:
    name: str
    endpoint: str
    api_key: str
    model: str

    @property
    def configured(self) -> bool:
        return bool(self.endpoint and self.api_key and self.model)


@dataclass(frozen=True)
class VisionStatus:
    name: str
    configured: bool
    model: str
    message: str
    missing: tuple[str, ...] = ()


class VisionCallError(RuntimeError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def get_vision_config() -> VisionConfig:
    return VisionConfig(
        name=os.getenv("REEL_DIRECTOR_VISION_PROVIDER", "vision-provider").strip(),
        endpoint=os.getenv("REEL_DIRECTOR_VISION_ENDPOINT", "").strip(),
        api_key=os.getenv("REEL_DIRECTOR_VISION_API_KEY", "").strip(),
        model=os.getenv("REEL_DIRECTOR_VISION_MODEL", "").strip(),
    )


def get_vision_status() -> VisionStatus:
    config = get_vision_config()
    missing = tuple(
        label
        for label, value in (
            ("Endpoint", config.endpoint),
            ("API Key", config.api_key),
            ("Model", config.model),
        )
        if not value
    )
    return VisionStatus(
        name=config.name,
        configured=config.configured,
        model=config.model or "未选择模型",
        message=(
            "视觉理解 Provider 已配置。"
            if config.configured
            else f"视觉理解 Provider 未配置：缺少{'、'.join(missing) or '配置'}。"
        ),
        missing=missing,
    )


def _image_data_url(path: Path, content_type: str) -> str:
    mime = content_type if content_type.startswith("image/") else "image/jpeg"
    payload = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{payload}"


def _video_frame_data_urls(path: Path) -> list[str]:
    executable = shutil.which("ffmpeg")
    if not executable:
        raise VisionCallError(
            "vision_video_frames_unavailable",
            "视频视觉理解需要 ffmpeg 抽取关键帧，本机尚未安装 ffmpeg。",
        )
    with tempfile.TemporaryDirectory(prefix="reel-director-vision-") as temp_dir:
        output_pattern = str(Path(temp_dir) / "frame-%02d.jpg")
        command = [
            executable,
            "-v",
            "error",
            "-i",
            str(path),
            "-vf",
            "fps=1/2,scale='min(960,iw)':-2",
            "-frames:v",
            "3",
            "-q:v",
            "2",
            output_pattern,
        ]
        try:
            subprocess.run(
                command,
                capture_output=True,
                check=True,
                timeout=45,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            raise VisionCallError(
                "vision_video_frames_failed",
                "无法从参考视频提取视觉分析帧。",
            ) from exc
        frames = sorted(Path(temp_dir).glob("frame-*.jpg"))
        if not frames:
            raise VisionCallError(
                "vision_video_frames_failed",
                "参考视频没有提取到可分析的画面帧。",
            )
        return [_image_data_url(frame, "image/jpeg") for frame in frames]


def _media_data_urls(path: Path, content_type: str) -> list[str]:
    if content_type.startswith("image/"):
        return [_image_data_url(path, content_type)]
    if content_type.startswith("video/"):
        return _video_frame_data_urls(path)
    raise VisionCallError(
        "vision_media_unsupported",
        "视觉理解当前仅支持图片和视频素材。",
    )


def _system_prompt() -> str:
    return (
        "你是营销素材视觉条件分析器。只描述画面中可以观察到的信息，不推断品牌、"
        "功效、身份或画面中不存在的事实。输出单个 JSON 对象，不要 Markdown。"
        "字段必须为 summary、identity_attributes、appearance_attributes、"
        "scene_attributes、style_attributes、must_preserve、excluded_features。"
        "summary 是简短中文摘要；其余字段是中文短句数组。identity_attributes "
        "只写稳定可复用的身份/主体特征；must_preserve 写生成时必须保持的外观细节。"
    )


def _content_text(payload: dict[str, Any]) -> str:
    try:
        content = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise VisionCallError(
            "vision_invalid_response",
            "视觉 Provider 响应缺少 choices[0].message.content。",
        ) from exc
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            str(item.get("text") or "")
            for item in content
            if isinstance(item, dict)
        ).strip()
    raise VisionCallError(
        "vision_invalid_response",
        "视觉 Provider 返回了无法解析的内容。",
    )


def _parse_analysis(text: str) -> AssetAnalysisInput:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        cleaned = cleaned.rsplit("```", 1)[0].strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end <= start:
        raise VisionCallError(
            "vision_invalid_analysis",
            "视觉 Provider 没有返回 JSON 分析结果。",
        )
    try:
        payload = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as exc:
        raise VisionCallError(
            "vision_invalid_analysis",
            "视觉 Provider 返回的 JSON 无法解析。",
        ) from exc
    if not isinstance(payload, dict):
        raise VisionCallError(
            "vision_invalid_analysis",
            "视觉分析结果必须是 JSON 对象。",
        )
    payload["status"] = "draft"
    try:
        return AssetAnalysisInput.model_validate(payload)
    except ValueError as exc:
        raise VisionCallError(
            "vision_invalid_analysis",
            "视觉分析结果缺少必要字段或字段格式不正确。",
        ) from exc


def analyze_asset(
    config: VisionConfig,
    *,
    path: Path,
    content_type: str,
    filename: str,
    display_name: str,
    roles: list[str],
    transport: httpx.BaseTransport | None = None,
) -> tuple[AssetAnalysisInput, dict[str, Any], list[str]]:
    if not config.configured:
        raise VisionCallError(
            "vision_provider_not_configured",
            get_vision_status().message,
        )
    data_urls = _media_data_urls(path, content_type)
    context = (
        f"素材名称：{display_name or filename}；文件名：{filename}；"
        f"已标注用途：{'、'.join(roles) or '未标注'}。"
        "请结合用途识别需要保持的商品、人物、场景和风格事实。"
    )
    content: list[dict[str, Any]] = [
        {"type": "text", "text": context},
        *(
            {"type": "image_url", "image_url": {"url": data_url}}
            for data_url in data_urls[:4]
        ),
    ]
    request_body = {
        "model": config.model,
        "messages": [
            {"role": "system", "content": _system_prompt()},
            {"role": "user", "content": content},
        ],
        "temperature": 0,
    }
    try:
        with httpx.Client(
            transport=transport,
            timeout=float(os.getenv("REEL_DIRECTOR_VISION_TIMEOUT_SECONDS", "60")),
        ) as client:
            response = client.post(
                config.endpoint,
                headers={
                    "Authorization": f"Bearer {config.api_key}",
                    "Content-Type": "application/json",
                },
                json=request_body,
            )
    except httpx.HTTPError as exc:
        raise VisionCallError(
            "vision_network_error",
            f"无法连接视觉理解 Provider：{type(exc).__name__}。",
        ) from exc
    if response.is_error:
        raise VisionCallError(
            "vision_request_failed",
            f"视觉理解 Provider 请求失败（HTTP {response.status_code}）。",
        )
    try:
        payload = response.json()
    except ValueError as exc:
        raise VisionCallError(
            "vision_invalid_response",
            "视觉理解 Provider 返回了非 JSON 响应。",
        ) from exc
    if not isinstance(payload, dict):
        raise VisionCallError(
            "vision_invalid_response",
            "视觉理解 Provider 响应必须是 JSON 对象。",
        )
    analysis = _parse_analysis(_content_text(payload))
    return analysis, payload, data_urls
