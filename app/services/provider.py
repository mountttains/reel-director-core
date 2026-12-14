from __future__ import annotations

import json
import os
from hashlib import sha256
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urljoin, urlparse

import httpx

from app.services.outbound_url import UnsafeOutboundUrl, validate_outbound_url


SUPPORTED_STATUSES = frozenset(
    {"pending", "queued", "running", "succeeded", "failed", "cancelled", "expired"}
)
TERMINAL_STATUSES = frozenset({"succeeded", "failed", "cancelled", "expired"})
PROVIDER_NOT_CONFIGURED = "provider_not_configured"
STATUS_ALIASES = {
    "pending": "pending",
    "submitted": "pending",
    "accepted": "queued",
    "queued": "queued",
    "waiting": "queued",
    "running": "running",
    "processing": "running",
    "in_progress": "running",
    "in-progress": "running",
    "generating": "running",
    "succeeded": "succeeded",
    "success": "succeeded",
    "completed": "succeeded",
    "complete": "succeeded",
    "done": "succeeded",
    "failed": "failed",
    "error": "failed",
    "cancelled": "cancelled",
    "canceled": "cancelled",
    "expired": "expired",
    "timeout": "expired",
    "timed_out": "expired",
}


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    endpoint: str
    api_key: str
    model: str

    @property
    def configured(self) -> bool:
        return bool(
            self.name
            and self.name.lower() != "none"
            and self.endpoint
            and self.api_key
            and self.model
        )


@dataclass(frozen=True)
class ProviderStatus:
    name: str
    configured: bool
    model: str
    message: str
    missing: tuple[str, ...] = ()


@dataclass(frozen=True)
class ProviderResult:
    provider_task_id: str | None
    model_version: str
    status: str
    output: dict[str, Any]
    error_code: str | None
    error_message: str | None
    raw: dict[str, Any]


class ProviderCallError(RuntimeError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def get_provider_config() -> ProviderConfig:
    return ProviderConfig(
        name=os.getenv("REEL_DIRECTOR_VIDEO_PROVIDER", "none").strip() or "none",
        endpoint=os.getenv("REEL_DIRECTOR_VIDEO_ENDPOINT", "").strip(),
        api_key=os.getenv("REEL_DIRECTOR_VIDEO_API_KEY", "").strip(),
        model=(
            os.getenv("REEL_DIRECTOR_VIDEO_MODEL", "").strip()
            or os.getenv("REEL_DIRECTOR_VIDEO_MODEL_VERSION", "").strip()
        ),
    )


def get_provider_status() -> ProviderStatus:
    config = get_provider_config()
    missing = tuple(
        label
        for label, value in (
            ("Provider", config.name if config.name.lower() != "none" else ""),
            ("Endpoint", config.endpoint),
            ("API Key", config.api_key),
            ("Model", config.model),
        )
        if not value
    )
    configured = config.configured
    return ProviderStatus(
        name=config.name,
        configured=configured,
        model=config.model or "未选择模型",
        message=(
            "视频生成 Provider 已配置。"
            if configured
            else f"视频生成 Provider 未配置：缺少{'、'.join(missing)}。"
        ),
        missing=missing,
    )


def normalize_status(value: Any, *, default: str = "queued") -> str:
    normalized = str(value or "").strip().lower().replace(" ", "_")
    return STATUS_ALIASES.get(normalized, default)


def _json_object(response: httpx.Response) -> dict[str, Any]:
    try:
        payload = response.json()
    except (json.JSONDecodeError, ValueError) as exc:
        raise ProviderCallError(
            "provider_invalid_response",
            "Provider 返回了非 JSON 响应。",
        ) from exc
    if not isinstance(payload, dict):
        raise ProviderCallError(
            "provider_invalid_response",
            "Provider 响应必须是 JSON 对象。",
        )
    return payload


def _sources(payload: dict[str, Any]) -> list[dict[str, Any]]:
    sources = [payload]
    for key in ("result", "content", "data"):
        value = payload.get(key)
        if isinstance(value, dict):
            sources.insert(0, value)
            for nested_key in ("result", "content"):
                nested = value.get(nested_key)
                if isinstance(nested, dict):
                    sources.insert(0, nested)
    return sources


def _pick(payload: dict[str, Any], *keys: str) -> Any:
    for source in _sources(payload):
        for key in keys:
            value = source.get(key)
            if value is not None and value != "":
                return value
    return None


def _output(payload: dict[str, Any]) -> dict[str, Any]:
    value = _pick(
        payload,
        "output",
        "outputs",
        "result",
        "video",
        "download_url",
        "video_url",
        "videoUrl",
        "output_url",
        "outputUrl",
        "url",
    )
    if isinstance(value, dict):
        return value
    if isinstance(value, list):
        return {"items": value}
    if isinstance(value, str):
        return {"url": value}
    return {}


def _error(payload: dict[str, Any], status: str) -> tuple[str | None, str | None]:
    if status not in {"failed", "cancelled", "expired"}:
        return None, None
    error_value = _pick(payload, "error")
    if isinstance(error_value, dict):
        code = (
            error_value.get("code")
            or error_value.get("type")
            or _pick(payload, "error_code")
            or f"provider_{status}"
        )
        message = error_value.get("message") or _pick(payload, "message")
    else:
        code = _pick(payload, "error_code") or f"provider_{status}"
        message = (
            error_value
            if isinstance(error_value, str)
            else _pick(payload, "message", "detail")
        )
    return str(code), str(message or f"Provider 任务状态为 {status}。")


def _result(
    payload: dict[str, Any],
    *,
    fallback_task_id: str | None,
    configured_model: str,
    default_status: str,
) -> ProviderResult:
    raw_status = _pick(
        payload,
        "status",
        "state",
        "task_status",
        "taskStatus",
        "generation_status",
        "generationStatus",
    )
    status = normalize_status(raw_status, default=default_status)
    task_id_value = _pick(payload, "provider_task_id", "task_id", "taskId", "id")
    task_id = str(task_id_value) if task_id_value else fallback_task_id
    model_version = str(
        _pick(
            payload,
            "model_version",
            "modelVersion",
            "model",
            "model_name",
            "modelName",
        )
        or configured_model
    )
    error_code, error_message = _error(payload, status)
    return ProviderResult(
        provider_task_id=task_id,
        model_version=model_version,
        status=status,
        output=_output(payload),
        error_code=error_code,
        error_message=error_message,
        raw=payload,
    )


def _request_headers(config: ProviderConfig, *, target: str | None = None) -> dict[str, str]:
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    if target is None or (
        urlparse(target).scheme,
        urlparse(target).netloc,
    ) == (
        urlparse(config.endpoint).scheme,
        urlparse(config.endpoint).netloc,
    ):
        headers["Authorization"] = f"Bearer {config.api_key}"
    return headers


def _safe_status_url(config: ProviderConfig, value: Any) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    endpoint = urlparse(config.endpoint)
    target = urlparse(value)
    if (target.scheme, target.netloc) == (endpoint.scheme, endpoint.netloc):
        return value
    return None


def _http_error(response: httpx.Response) -> ProviderCallError:
    message = f"Provider 请求失败（HTTP {response.status_code}）。"
    try:
        payload = response.json()
        if isinstance(payload, dict):
            candidate = payload.get("message") or payload.get("detail")
            if isinstance(candidate, str) and candidate.strip():
                message = candidate.strip()
    except (json.JSONDecodeError, ValueError):
        pass
    return ProviderCallError("provider_request_failed", message)


def submit_generation(
    config: ProviderConfig,
    *,
    prompt: str,
    parameters: dict[str, Any],
    model: str | None = None,
    transport: httpx.BaseTransport | None = None,
) -> ProviderResult:
    if not config.configured:
        raise ProviderCallError(
            PROVIDER_NOT_CONFIGURED,
            "视频生成 Provider 未配置。",
        )
    request_body = {
        "provider": config.name,
        "model": model or config.model,
        "prompt": prompt,
        "parameters": parameters,
    }
    try:
        with httpx.Client(
            transport=transport,
            timeout=float(os.getenv("REEL_DIRECTOR_VIDEO_TIMEOUT_SECONDS", "30")),
        ) as client:
            response = client.post(
                config.endpoint,
                headers=_request_headers(config),
                json=request_body,
            )
    except httpx.HTTPError as exc:
        raise ProviderCallError(
            "provider_network_error",
            f"无法连接视频生成 Provider：{type(exc).__name__}。",
        ) from exc
    if response.is_error:
        raise _http_error(response)
    payload = _json_object(response)
    result = _result(
        payload,
        fallback_task_id=None,
        configured_model=config.model,
        default_status="queued",
    )
    if not result.provider_task_id:
        raise ProviderCallError(
            "provider_invalid_response",
            "Provider 响应缺少服务端任务 ID。",
        )
    return result


def poll_generation(
    config: ProviderConfig,
    *,
    provider_task_id: str,
    status_url: str | None = None,
    transport: httpx.BaseTransport | None = None,
) -> ProviderResult:
    if not config.configured:
        raise ProviderCallError(
            PROVIDER_NOT_CONFIGURED,
            "视频生成 Provider 未配置。",
        )
    safe_url = _safe_status_url(config, status_url)
    endpoint = safe_url or urljoin(
        config.endpoint.rstrip("/") + "/",
        quote(provider_task_id, safe=""),
    )
    try:
        with httpx.Client(
            transport=transport,
            timeout=float(os.getenv("REEL_DIRECTOR_VIDEO_TIMEOUT_SECONDS", "30")),
        ) as client:
            response = client.get(endpoint, headers=_request_headers(config, target=endpoint))
    except httpx.HTTPError as exc:
        raise ProviderCallError(
            "provider_network_error",
            f"无法查询视频生成 Provider：{type(exc).__name__}。",
        ) from exc
    if response.is_error:
        raise _http_error(response)
    return _result(
        _json_object(response),
        fallback_task_id=provider_task_id,
        configured_model=config.model,
        default_status="running",
    )


def output_url(output: dict[str, Any]) -> str | None:
    value = (
        output.get("url")
        or output.get("video_url")
        or output.get("videoUrl")
        or output.get("output_url")
        or output.get("outputUrl")
        or output.get("download_url")
        or output.get("downloadUrl")
    )
    if isinstance(value, str) and value.startswith(("http://", "https://")):
        return value
    items = output.get("items")
    if isinstance(items, list):
        for item in items:
            if isinstance(item, dict):
                nested = output_url(item)
                if nested:
                    return nested
    return None


def download_output(
    config: ProviderConfig,
    url: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> tuple[bytes, str]:
    max_bytes = int(os.getenv("REEL_DIRECTOR_MAX_UPLOAD_MB", "50")) * 1024 * 1024
    try:
        safe_url = validate_outbound_url(url)
    except UnsafeOutboundUrl as exc:
        raise ProviderCallError("provider_unsafe_output", str(exc)) from exc
    try:
        with httpx.Client(
            transport=transport,
            timeout=float(os.getenv("REEL_DIRECTOR_VIDEO_TIMEOUT_SECONDS", "30")),
            follow_redirects=False,
        ) as client:
            for _redirect_count in range(4):
                chunks: list[bytes] = []
                with client.stream(
                    "GET",
                    safe_url,
                    headers=_request_headers(config, target=safe_url),
                ) as response:
                    if response.is_redirect:
                        location = response.headers.get("location")
                        if not location:
                            raise ProviderCallError(
                                "provider_output_download_failed",
                                "Provider 输出重定向缺少目标地址。",
                            )
                        try:
                            safe_url = validate_outbound_url(
                                urljoin(safe_url, location)
                            )
                        except UnsafeOutboundUrl as exc:
                            raise ProviderCallError(
                                "provider_unsafe_output",
                                str(exc),
                            ) from exc
                        continue
                    if response.is_error:
                        raise _http_error(response)
                    size = 0
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > max_bytes:
                            raise ProviderCallError(
                                "provider_output_too_large",
                                "Provider 输出文件超过本地保存上限。",
                            )
                        chunks.append(chunk)
                    content_type = response.headers.get(
                        "content-type",
                        "",
                    ).split(";")[0]
                data = b"".join(chunks)
                if not data:
                    raise ProviderCallError(
                        "provider_invalid_output",
                        "Provider 输出文件为空。",
                    )
                return data, content_type or "application/octet-stream"
            raise ProviderCallError(
                "provider_output_download_failed",
                "Provider 输出重定向次数过多。",
            )
    except ProviderCallError:
        raise
    except httpx.HTTPError as exc:
        raise ProviderCallError(
            "provider_output_download_failed",
            f"下载 Provider 输出失败：{type(exc).__name__}。",
        ) from exc


def evidence_sha256(payload: dict[str, Any]) -> str:
    encoded = json.dumps(
        payload,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return sha256(encoded).hexdigest()
