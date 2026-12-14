from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

from app.db import initialize
from app.routes import (
    assets,
    evaluations,
    generations,
    model_runs,
    plans,
    projects,
    prompt_templates,
    traces,
    viral,
)
from app.services.provider import get_provider_status
from app.services.vision import get_vision_status


APP_ROOT = Path(__file__).resolve().parent
WEB_ROOT = APP_ROOT / "web"
load_dotenv(APP_ROOT.parent / ".env")


def create_app(data_dir: Path | None = None) -> FastAPI:
    root = (
        data_dir
        or Path(os.getenv("REEL_DIRECTOR_DATA_DIR", APP_ROOT.parent / "data"))
    ).resolve()
    upload_dir = root / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    db_path = root / "reel_director.sqlite3"
    initialize(db_path)

    app = FastAPI(title="ReelDirector", version="0.2.0")
    app.state.db_path = db_path
    app.state.upload_dir = upload_dir
    app.mount("/static", StaticFiles(directory=WEB_ROOT), name="static")

    app.include_router(projects.router)
    app.include_router(assets.router)
    app.include_router(plans.router)
    app.include_router(evaluations.router)
    app.include_router(generations.router)
    app.include_router(model_runs.router)
    app.include_router(traces.router)
    app.include_router(viral.router)
    app.include_router(prompt_templates.router)

    @app.get("/", include_in_schema=False)
    def index() -> FileResponse:
        return FileResponse(WEB_ROOT / "index.html")

    @app.get("/workspace", include_in_schema=False)
    def workspace() -> FileResponse:
        return FileResponse(WEB_ROOT / "index.html")

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        provider = get_provider_status()
        vision = get_vision_status()
        provider_payload = {
            "name": provider.name,
            "configured": provider.configured,
            "model": provider.model,
            "message": provider.message,
            "missing": list(provider.missing),
        }
        if not provider.configured:
            provider_payload["code"] = "provider_not_configured"
        vision_payload = {
            "name": vision.name,
            "configured": vision.configured,
            "model": vision.model,
            "message": vision.message,
            "missing": list(vision.missing),
        }
        if not vision.configured:
            vision_payload["code"] = "vision_provider_not_configured"
        return {
            "status": "ok",
            "mode": "local",
            "provider": provider_payload,
            "vision_provider": vision_payload,
        }

    return app


app = create_app()
