from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any


def probe_media(path: Path) -> dict[str, Any]:
    executable = shutil.which("ffprobe")
    if not executable:
        return {"status": "unavailable", "reason": "ffprobe_not_installed"}
    try:
        result = subprocess.run(
            [
                executable,
                "-v",
                "error",
                "-show_entries",
                "format=duration,format_name:stream=index,codec_type,codec_name,width,height,duration,r_frame_rate",
                "-of",
                "json",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=True,
        )
        raw = json.loads(result.stdout)
        streams = raw.get("streams") or []
        stream = next(
            (item for item in streams if item.get("codec_type") == "video"),
            streams[0] if streams else {},
        )
        media: dict[str, Any] = {"status": "verified", "ffprobe": raw}

        # Only expose facts returned by ffprobe. Missing values stay missing so
        # callers cannot mistake a default for a measured width, height or duration.
        for source, target in (("width", "width"), ("height", "height")):
            value = stream.get(source)
            if isinstance(value, int) and value > 0:
                media[target] = value
        if stream.get("codec_name"):
            media["codec"] = str(stream["codec_name"])
        if stream.get("codec_type"):
            media["stream_type"] = str(stream["codec_type"])

        duration = (raw.get("format") or {}).get("duration") or stream.get("duration")
        try:
            duration_seconds = float(duration)
        except (TypeError, ValueError):
            pass
        else:
            if duration_seconds >= 0:
                media["duration_seconds"] = round(duration_seconds, 3)

        frame_rate = stream.get("r_frame_rate")
        if isinstance(frame_rate, str) and "/" in frame_rate:
            numerator, denominator = frame_rate.split("/", 1)
            try:
                fps = float(numerator) / float(denominator)
            except (TypeError, ValueError, ZeroDivisionError):
                pass
            else:
                if fps > 0:
                    media["fps"] = round(fps, 3)
        media["format_name"] = (raw.get("format") or {}).get("format_name")
        return media
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
        return {"status": "unavailable", "reason": "ffprobe_failed"}
