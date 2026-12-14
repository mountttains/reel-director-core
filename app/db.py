from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Iterator


JSON_FIELDS = {
    "media_json",
    "plan_json",
    "scores_json",
    "checks_json",
    "analysis_json",
    "params_json",
    "provider_response_json",
    "output_json",
    "request_json",
    "response_json",
    "usage_json",
    "cost_json",
    "template_json",
    "tags_json",
}
ASSET_ROLES = {
    "product",
    "person",
    "scene",
    "style",
    "first_frame",
    "last_frame",
    "reference_video",
    "generated_film",
}
SCHEMA_VERSION = 10
LEGACY_ROLE_NOTE = "由旧版项目附件迁移；原始资产角色未记录。"


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


def record_asset_role(
    conn: sqlite3.Connection,
    asset_id: str,
    role: str,
    created_at: str | None = None,
) -> None:
    conn.execute(
        """
        INSERT OR IGNORE INTO asset_roles (asset_id, role, created_at)
        VALUES (?, ?, ?)
        """,
        (asset_id, role, created_at or now_iso()),
    )


def row_dict(row: sqlite3.Row) -> dict[str, Any]:
    value = dict(row)
    for key in tuple(value):
        if key in JSON_FIELDS and value[key]:
            value[key.removesuffix("_json")] = json.loads(value.pop(key))
    return value


@contextmanager
def connect(db_path: Path) -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _table_columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {str(row["name"]) for row in conn.execute(f"PRAGMA table_info({table})")}


def _table_exists(conn: sqlite3.Connection, table: str) -> bool:
    return bool(
        conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
            (table,),
        ).fetchone()
    )


def _create_core_tables(conn: sqlite3.Connection) -> None:
    statements = (
        """
        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            product_name TEXT NOT NULL,
            marketing_goal TEXT NOT NULL,
            audience TEXT NOT NULL,
            tone TEXT NOT NULL,
            primary_selling_point TEXT NOT NULL,
            call_to_action TEXT NOT NULL,
            duration_seconds INTEGER NOT NULL,
            aspect_ratio TEXT NOT NULL,
            platform TEXT NOT NULL,
            visual_style TEXT NOT NULL,
            required_elements TEXT NOT NULL,
            negative_constraints TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """,
        """
        CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY,
            filename TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            content_type TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            media_json TEXT NOT NULL,
            asset_type TEXT NOT NULL,
            source TEXT NOT NULL,
            source_task_id TEXT,
            display_name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            is_favorite INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """,
        """
        CREATE TABLE IF NOT EXISTS plans (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            version INTEGER NOT NULL,
            plan_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """,
        """
        CREATE TABLE IF NOT EXISTS generation_tasks (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            plan_id TEXT NOT NULL REFERENCES plans(id),
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            model_version TEXT NOT NULL DEFAULT '',
            prompt TEXT NOT NULL,
            params_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL,
            provider_task_id TEXT,
            provider_response_json TEXT,
            output_json TEXT,
            output_url TEXT,
            error_code TEXT,
            error_message TEXT,
            submitted_at TEXT,
            completed_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """,
        """
        CREATE TABLE IF NOT EXISTS evaluations (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            plan_id TEXT NOT NULL REFERENCES plans(id),
            task_id TEXT REFERENCES generation_tasks(id),
            scores_json TEXT NOT NULL,
            checks_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """,
    )
    for statement in statements:
        conn.execute(statement)


def _create_project_assets_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS project_assets (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            is_locked INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            UNIQUE(project_id, asset_id, role)
        );
        """
    )


def _create_asset_roles_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS asset_roles (
            asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (asset_id, role)
        );
        """
    )


def _create_asset_analyses_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS asset_analyses (
            id TEXT PRIMARY KEY,
            asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
            version INTEGER NOT NULL,
            source TEXT NOT NULL,
            model TEXT NOT NULL DEFAULT '',
            prompt_version TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            analysis_json TEXT NOT NULL,
            input_sha256 TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(asset_id, version)
        );
        """
    )


def _create_viral_templates_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS viral_templates (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            source_asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
            status TEXT NOT NULL DEFAULT 'confirmed',
            template_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )


def _create_saved_prompt_templates_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS saved_prompt_templates (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            source_task_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )


def _create_model_runs_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS model_runs (
            id TEXT PRIMARY KEY,
            run_type TEXT NOT NULL,
            status TEXT NOT NULL,
            provider TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            model_version TEXT NOT NULL DEFAULT '',
            prompt_version TEXT NOT NULL DEFAULT '',
            project_id TEXT,
            asset_id TEXT,
            analysis_id TEXT,
            task_id TEXT,
            input_sha256 TEXT NOT NULL DEFAULT '',
            request_json TEXT,
            response_json TEXT,
            usage_json TEXT,
            cost_json TEXT,
            error_code TEXT,
            error_message TEXT,
            latency_ms INTEGER,
            started_at TEXT NOT NULL,
            completed_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )


def _asset_type_from_content_type(content_type: str) -> str:
    if content_type.startswith("image/"):
        return "image"
    if content_type.startswith("video/"):
        return "video"
    if content_type.startswith("audio/"):
        return "audio"
    if content_type.startswith("text/"):
        return "text"
    return "file"


def _legacy_asset_values(row: dict[str, Any]) -> tuple[Any, ...] | None:
    asset_id = row.get("id")
    if not asset_id:
        return None
    created = row.get("created_at") or now_iso()
    content_type = row.get("content_type") or "application/octet-stream"
    description = row.get("description") or LEGACY_ROLE_NOTE
    return (
        asset_id,
        row.get("filename") or row.get("stored_name") or str(asset_id),
        row.get("stored_name") or row.get("filename") or str(asset_id),
        content_type,
        row.get("sha256") or "",
        int(row.get("size_bytes") or 0),
        row.get("media_json")
        or json.dumps(
            {
                "status": "unavailable",
                "reason": "legacy_media_facts_not_recorded",
            }
        ),
        row.get("asset_type") or _asset_type_from_content_type(content_type),
        row.get("source") or "upload",
        row.get("source_task_id"),
        row.get("display_name") or row.get("filename") or row.get("stored_name") or str(asset_id),
        description,
        int(bool(row.get("is_favorite"))),
        created,
        row.get("updated_at") or created,
    )


def _legacy_role(row: dict[str, Any]) -> str:
    role = str(row.get("role") or "")
    if role in ASSET_ROLES:
        return role
    return (
        "reference_video"
        if str(row.get("content_type") or "").startswith("video/")
        else "style"
    )


def _insert_assets(conn: sqlite3.Connection, rows: list[dict[str, Any]]) -> None:
    for row in rows:
        values = _legacy_asset_values(row)
        if values is None:
            continue
        conn.execute(
            """
            INSERT OR IGNORE INTO assets (
                id, filename, stored_name, content_type, sha256, size_bytes, media_json,
                asset_type, source, source_task_id, display_name, description,
                is_favorite, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            values,
        )


def _restore_project_asset_links(
    conn: sqlite3.Connection,
    links: list[dict[str, Any]],
) -> None:
    for link in links:
        role = str(link.get("role") or "style")
        if role not in ASSET_ROLES:
            role = "style"
        conn.execute(
            """
            INSERT OR IGNORE INTO project_assets (
                id, project_id, asset_id, role, is_locked, sort_order, created_at
            )
            SELECT ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM projects WHERE id = ?)
              AND EXISTS (SELECT 1 FROM assets WHERE id = ?)
            """,
            (
                link.get("id") or uuid.uuid4().hex,
                link.get("project_id"),
                link.get("asset_id"),
                role,
                int(bool(link.get("is_locked"))),
                int(link.get("sort_order") or 0),
                link.get("created_at") or now_iso(),
                link.get("project_id"),
                link.get("asset_id"),
            ),
        )


def _migrate_assets(conn: sqlite3.Connection) -> None:
    current_columns = _table_columns(conn, "assets")
    legacy_columns = _table_columns(conn, "assets_legacy")
    current_is_legacy = "project_id" in current_columns

    if not legacy_columns and (not current_columns or not current_is_legacy):
        return

    preserved_links: list[dict[str, Any]] = []
    if _table_exists(conn, "project_assets"):
        preserved_links = [
            dict(row)
            for row in conn.execute(
                """
                SELECT id, project_id, asset_id, role, is_locked, sort_order, created_at
                FROM project_assets
                """
            )
        ]
        conn.execute("DROP TABLE project_assets")

    current_rows = (
        [dict(row) for row in conn.execute("SELECT * FROM assets")]
        if current_columns
        else []
    )
    legacy_rows = (
        [dict(row) for row in conn.execute("SELECT * FROM assets_legacy")]
        if legacy_columns
        else []
    )

    if current_columns:
        conn.execute("DROP TABLE assets")
    _create_core_tables(conn)

    # Prefer rows from the newest assets table if an interrupted migration left both.
    _insert_assets(conn, current_rows)
    _insert_assets(conn, legacy_rows)

    inferred_links = [
        {
            "id": uuid.uuid4().hex,
            "project_id": row.get("project_id"),
            "asset_id": row.get("id"),
            "role": _legacy_role(row),
            "is_locked": row.get("is_locked", False),
            "sort_order": row.get("sort_order", 0),
            "created_at": row.get("created_at"),
        }
        for row in [*current_rows, *legacy_rows]
        if row.get("project_id")
    ]

    if legacy_columns:
        conn.execute("DROP TABLE assets_legacy")
    _create_project_assets_table(conn)
    _restore_project_asset_links(conn, [*preserved_links, *inferred_links])


def _ensure_asset_columns(conn: sqlite3.Connection) -> None:
    columns = _table_columns(conn, "assets")
    additions = {
        "asset_type": "TEXT NOT NULL DEFAULT 'file'",
        "source": "TEXT NOT NULL DEFAULT 'upload'",
        "source_task_id": "TEXT",
        "display_name": "TEXT NOT NULL DEFAULT ''",
        "description": "TEXT NOT NULL DEFAULT ''",
        "is_favorite": "INTEGER NOT NULL DEFAULT 0",
        "updated_at": "TEXT NOT NULL DEFAULT ''",
    }
    for name, definition in additions.items():
        if name not in columns:
            conn.execute(f"ALTER TABLE assets ADD COLUMN {name} {definition}")
    conn.execute(
        """
        UPDATE assets
        SET display_name = CASE
                WHEN TRIM(COALESCE(display_name, '')) = '' THEN filename
                ELSE display_name
            END,
            updated_at = CASE
                WHEN TRIM(COALESCE(updated_at, '')) = '' THEN created_at
                ELSE updated_at
            END
        """
    )


def _ensure_project_columns(conn: sqlite3.Connection) -> None:
    columns = _table_columns(conn, "projects")
    if "platform" not in columns:
        conn.execute("ALTER TABLE projects ADD COLUMN platform TEXT NOT NULL DEFAULT ''")


def _ensure_generation_columns(conn: sqlite3.Connection) -> None:
    columns = _table_columns(conn, "generation_tasks")
    additions = {
        "model_version": "TEXT NOT NULL DEFAULT ''",
        "params_json": "TEXT NOT NULL DEFAULT '{}'",
        "provider_response_json": "TEXT",
        "output_json": "TEXT",
        "error_code": "TEXT",
        "submitted_at": "TEXT",
        "completed_at": "TEXT",
    }
    for name, definition in additions.items():
        if name not in columns:
            conn.execute(
                f"ALTER TABLE generation_tasks ADD COLUMN {name} {definition}"
            )
    conn.execute(
        """
        UPDATE generation_tasks
        SET model_version = CASE
                WHEN TRIM(COALESCE(model_version, '')) = '' THEN model
                ELSE model_version
            END,
            params_json = CASE
                WHEN params_json IS NULL OR TRIM(params_json) = '' THEN '{}'
                ELSE params_json
            END,
            error_code = CASE
                WHEN status = 'provider_not_configured'
                    THEN 'provider_not_configured'
                ELSE error_code
            END,
            completed_at = CASE
                WHEN status IN ('completed', 'failed', 'cancelled', 'expired')
                    THEN COALESCE(completed_at, updated_at)
                ELSE completed_at
            END,
            status = CASE
                WHEN status = 'completed' THEN 'succeeded'
                WHEN status = 'provider_not_configured' THEN 'failed'
                WHEN status = 'provider_configured_pending_adapter' THEN 'failed'
                ELSE status
            END
        """
    )


def _ensure_asset_analysis_columns(conn: sqlite3.Connection) -> None:
    columns = _table_columns(conn, "asset_analyses")
    if "prompt_version" not in columns:
        conn.execute(
            "ALTER TABLE asset_analyses ADD COLUMN prompt_version TEXT NOT NULL DEFAULT ''"
        )


def initialize(db_path: Path) -> None:
    with connect(db_path) as conn:
        conn.execute("BEGIN IMMEDIATE")
        _create_core_tables(conn)
        _migrate_assets(conn)
        _ensure_asset_columns(conn)
        _ensure_project_columns(conn)
        _ensure_generation_columns(conn)
        _create_project_assets_table(conn)
        _create_asset_roles_table(conn)
        _create_asset_analyses_table(conn)
        _ensure_asset_analysis_columns(conn)
        _create_viral_templates_table(conn)
        _create_saved_prompt_templates_table(conn)
        _create_model_runs_table(conn)
        conn.execute(
            """
            INSERT OR IGNORE INTO asset_roles (asset_id, role, created_at)
            SELECT asset_id, role, MIN(created_at)
            FROM project_assets
            GROUP BY asset_id, role
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_project_assets_project
            ON project_assets(project_id, sort_order, created_at)
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_project_assets_asset ON project_assets(asset_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_asset_roles_role ON asset_roles(role, asset_id)"
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_assets_created ON assets(created_at DESC)")
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_generation_tasks_project
            ON generation_tasks(project_id, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_generation_tasks_provider_task
            ON generation_tasks(provider_task_id)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_assets_source_task
            ON assets(source_task_id)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_asset_analyses_asset_version
            ON asset_analyses(asset_id, version DESC)
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_viral_templates_updated ON viral_templates(updated_at DESC)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_saved_prompt_templates_updated ON saved_prompt_templates(updated_at DESC)"
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_model_runs_asset_created
            ON model_runs(asset_id, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_model_runs_project_created
            ON model_runs(project_id, created_at DESC)
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_model_runs_type_status
            ON model_runs(run_type, status, created_at DESC)
            """
        )
        conn.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
