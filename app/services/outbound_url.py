from __future__ import annotations

import ipaddress
import os
import socket
from urllib.parse import urlparse


class UnsafeOutboundUrl(ValueError):
    pass


def _allowed_hosts() -> tuple[str, ...]:
    raw = os.getenv("REEL_DIRECTOR_OUTPUT_ALLOWED_HOSTS", "")
    return tuple(
        value.strip().lower().strip(".")
        for value in raw.split(",")
        if value.strip()
    )


def validate_outbound_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise UnsafeOutboundUrl("输出地址必须使用 HTTP(S) 并提供主机名。")
    if parsed.username or parsed.password:
        raise UnsafeOutboundUrl("输出地址不能包含用户凭据。")

    host = parsed.hostname.lower().strip(".")
    if host == "localhost" or host.endswith(".localhost"):
        raise UnsafeOutboundUrl("输出地址不能指向本机。")
    if host.endswith((".local", ".internal")):
        raise UnsafeOutboundUrl("输出地址不能指向本地或内部域名。")

    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address is not None and not address.is_global:
        raise UnsafeOutboundUrl("输出地址不能指向私网、回环或保留 IP。")

    allowed = _allowed_hosts()
    if allowed and not any(
        host == suffix or host.endswith(f".{suffix}")
        for suffix in allowed
    ):
        raise UnsafeOutboundUrl("输出地址不在配置的域名白名单中。")

    if address is None:
        try:
            resolved = socket.getaddrinfo(
                host,
                parsed.port or (443 if parsed.scheme == "https" else 80),
                type=socket.SOCK_STREAM,
            )
        except (socket.gaierror, OSError):
            # httpx will surface connection failures. Resolution is best-effort
            # here so mocked transports and offline tests remain deterministic.
            resolved = []
        for item in resolved:
            try:
                resolved_address = ipaddress.ip_address(item[4][0])
            except (ValueError, IndexError):
                continue
            if not resolved_address.is_global:
                raise UnsafeOutboundUrl(
                    "输出域名解析到了私网、回环或保留 IP。"
                )
    return parsed.geturl()
