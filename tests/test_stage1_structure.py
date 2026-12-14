import re
import sqlite3
from pathlib import Path

from app.main import create_app
from tests.test_app import ApiClient, project_payload


def upload_global_asset(client: ApiClient, name: str = "bottle.png") -> dict:
    response = client.post(
        "/api/assets",
        files={"file": (name, b"\x89PNG\r\n\x1a\nreference", "image/png")},
        data={"display_name": "产品瓶身"},
    )
    assert response.status_code == 201
    return response.json()


def parse_json(response) -> dict:
    return response.json()


def test_creation_workspace_contract_is_structured_and_explicit(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text
    for field_name in (
        "product_name",
        "marketing_goal",
        "audience",
        "primary_selling_point",
        "call_to_action",
        "duration_seconds",
        "aspect_ratio",
        "platform",
        "visual_style",
        "required_elements",
        "negative_constraints",
        "tone",
    ):
        assert f'name="{field_name}"' in html
    assert "系统当前理解" in html
    assert "asset_links" in script
    assert "project_assets" not in html
    for unsupported_wording in ("品牌知识", "商品知识", "知识库命中"):
        assert unsupported_wording not in html
    for input_name in (
        "title",
        "product_name",
        "marketing_goal",
        "audience",
        "call_to_action",
    ):
        assert not re.search(
            rf'<input name="{input_name}"[^>]*\bvalue=',
            html,
        )
    assert re.search(
        r'<textarea name="primary_selling_point"[^>]*>\s*</textarea>',
        html,
    )


def test_primary_navigation_exposes_core_creation_rail(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    navigation = re.search(
        r'<nav class="main-navigation-rail"[^>]*>(.*?)</nav>',
        html,
        re.DOTALL,
    )
    assert navigation
    labels = re.findall(r'<span class="rail-label">([^<]+)</span>', navigation.group(1))
    assert labels == [
        "新对话",
        "灵感Buddy",
        "无限画布",
        "爆款工厂",
        "投放数据",
        "资产库",
        "工具箱",
    ]
    for forbidden in ("后台管理", "用户管理", "消耗统计", "模型管理"):
        assert forbidden not in navigation.group(1)
    assert 'id="account-menu-btn"' in navigation.group(1)
    assert "ReelDirector" in navigation.group(1)
    assert 'aria-label="ReelDirector"' in navigation.group(1)


def test_conversation_workbench_keeps_composer_brief_and_advanced_canvas(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    css = client.get("/static/conversation-workbench.css").text
    script = client.get("/static/app.js").text

    assert "conversation-home" in html
    assert "conversation-composer-home" in html
    assert "conversation-template-grid" in html
    assert "conversation-workspace" in html
    assert "template-dialog" in html
    assert html.count("create-panel create-condition-group") == 4
    assert "asset-picker-panel handoff-condition-group" in html
    assert 'class="inspector legacy-inspector"' in html
    assert html.index("</main>") < html.index(
        '<aside class="inspector legacy-inspector"'
    )

    assert ".conversation-composer" in css
    assert ".conversation-thread" in css
    assert ".conversation-template-grid" in css
    assert ".template-use-form" in css
    assert "#conversation-asset-picker-backdrop" in css
    assert "z-index: 170" in css
    assert "prompt" in css
    for token in (
        "CONVERSATION_TEMPLATE_LIBRARY",
        "sendConversationPrompt",
        "conversationRunGeneration",
        "applyComposerOptionValue",
        "conversationLoadMessages",
        "conversationTemplateSlotType",
        "loadSavedPromptTemplates",
        "regenerateConversationMessage",
        "selectedAssetIds",
        "save-asset",
        "setNavigationActive",
        "setAccountMenuOpen",
    ):
        assert token in script
    for element_id in (
        "home-idea",
        "conversation-chat-idea",
        "conversation-thread",
        "conversation-chat-send",
        "template-prompt-preview",
        "composer-options-popover",
    ):
        assert f'id="{element_id}"' in html


def test_video_canvas_exposes_interactive_dag_workflow_controls(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text
    css = client.get("/static/workflow-canvas.css").text

    for element_id in (
        "workflow-stage",
        "workflow-node-layer",
        "workflow-edge-layer",
        "workflow-node-inspector",
        "workflow-inspector-body",
        "workflow-mini-map",
        "workflow-run",
        "workflow-auto-layout",
        "workflow-undo",
        "workflow-redo",
    ):
        assert f'id="{element_id}"' in html
    for token in (
        "workflowCanConnect",
        "workflowCreateConnection",
        "workflowZoomAt",
        "workflowAddNode",
        "workflowDeleteNode",
        "workflowPersistGraph",
        "workflowRunAll",
    ):
        assert token in script
    for selector in (
        ".workflow-node",
        ".workflow-port",
        ".workflow-node-palette",
        ".workflow-node-inspector",
        ".workflow-mini-map",
    ):
        assert selector in css


def test_viral_analysis_and_replication_are_first_class_workflows(
    tmp_path: Path,
) -> None:
    client = ApiClient(create_app(tmp_path))
    html = client.get("/").text
    script = client.get("/static/app.js").text

    for element_id in (
        "viral-factory-btn",
        "viral-workspace",
        "viral-template-form",
        "viral-replicate-form",
        "viral-template-list",
        "viral-create-replication",
    ):
        assert f'id="{element_id}"' in html
    for token in (
        "saveViralTemplate",
        "viralReplicationPrompt",
        "beginViralReplication",
        "openViralWorkspace",
        "loadViralTemplates",
    ):
        assert token in script
    assert "/api/viral-templates" in script


def test_global_asset_can_be_reused_and_survives_project_deletion(tmp_path: Path) -> None:
    app = create_app(tmp_path)
    client = ApiClient(app)
    first_project = client.post("/api/projects", json=project_payload()).json()
    second_payload = project_payload()
    second_payload["title"] = "夏日香氛第二支"
    second_project = client.post("/api/projects", json=second_payload).json()
    asset = upload_global_asset(client)

    first_link = client.post(
        f"/api/projects/{first_project['id']}/assets",
        json={
            "asset_id": asset["id"],
            "role": "product",
            "is_locked": True,
            "sort_order": 2,
        },
    )
    second_link = client.post(
        f"/api/projects/{second_project['id']}/assets",
        json={"asset_id": asset["id"], "role": "product", "is_locked": False},
    )
    assert first_link.status_code == 201
    assert second_link.status_code == 201
    assert first_link.json()["link_id"] != second_link.json()["link_id"]

    reused = client.get(f"/api/assets/{asset['id']}")
    assert reused.status_code == 200
    assert reused.json()["project_count"] == 2
    assert {item["project_id"] for item in reused.json()["projects"]} == {
        first_project["id"],
        second_project["id"],
    }

    loaded = client.get(f"/api/projects/{first_project['id']}").json()
    assert loaded["assets"][0]["id"] == asset["id"]
    assert loaded["assets"][0]["role"] == "product"
    assert loaded["assets"][0]["is_locked"] is True

    assert client.delete(f"/api/projects/{first_project['id']}").status_code == 204
    assert client.get(f"/api/projects/{first_project['id']}").status_code == 404
    assert client.get(f"/api/assets/{asset['id']}").status_code == 200
    remaining = client.get(f"/api/projects/{second_project['id']}").json()
    assert remaining["assets"][0]["id"] == asset["id"]


def test_existing_project_upload_compatibility_creates_global_asset(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()
    uploaded = client.post(
        f"/api/projects/{project['id']}/assets",
        files={"file": ("reference.png", b"legacy-compatible-upload", "image/png")},
    )
    assert uploaded.status_code == 201
    linked = uploaded.json()
    assert linked["role"] == "style"
    assert linked["link_id"]

    globals_response = client.get("/api/assets")
    assert globals_response.status_code == 200
    assert [item["id"] for item in globals_response.json()] == [linked["id"]]
    assert globals_response.json()[0]["storage_path"] == globals_response.json()[0]["stored_name"]
    assert client.get(f"/api/projects/{project['id']}").json()["assets"][0]["link_id"] == linked["link_id"]


def test_failed_project_upload_does_not_create_orphan_global_asset(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    missing_project = client.post(
        "/api/projects/not-a-project/assets",
        files={"file": ("reference.png", b"must-not-be-saved", "image/png")},
    )
    assert missing_project.status_code == 404

    project = client.post("/api/projects", json=project_payload()).json()
    invalid_role = client.post(
        f"/api/projects/{project['id']}/assets",
        files={"file": ("reference.png", b"must-not-be-saved", "image/png")},
        data={"role": "unknown"},
    )
    assert invalid_role.status_code == 422
    assert client.get("/api/assets").json() == []
    assert not any((tmp_path / "uploads").iterdir())


def test_plan_records_asset_ids_and_evaluation_returns_explainable_basis(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()
    asset = upload_global_asset(client)
    link = client.post(
        f"/api/projects/{project['id']}/assets",
        json={"asset_id": asset["id"], "role": "product", "is_locked": True},
    ).json()

    plan_response = client.post(f"/api/projects/{project['id']}/plan")
    assert plan_response.status_code == 201
    plan = plan_response.json()["plan"]
    assert plan["project_assets"][0]["link_id"] == link["link_id"]
    assert all(asset["id"] in shot["asset_ids"] for shot in plan["shots"])

    evaluation = client.post(f"/api/projects/{project['id']}/evaluate")
    assert evaluation.status_code == 201
    body = evaluation.json()
    assert body["basis"]["evaluator"] == "deterministic-rule-v2"
    assert body["basis"]["ruleset_version"] == "2.0.0"
    assert len(body["basis"]["input_sha256"]) == 64
    assert body["post_generation"]["status"] == "unavailable"
    for check in body["checks"]:
        assert {
            "id",
            "label",
            "status",
            "severity",
            "detail",
            "evidence",
            "shot_indexes",
            "asset_ids",
        } <= set(check)
    assert body["verdict"] in {"ready", "review"}

    loaded = client.get(f"/api/projects/{project['id']}").json()
    stored = loaded["evaluation"]["scores"]
    assert stored["score"] == body["score"]
    assert stored["basis"]["input_sha256"] == body["basis"]["input_sha256"]
    assert stored["post_generation"] == body["post_generation"]
    assert loaded["evaluation"]["checks"] == body["checks"]


def test_plural_domain_routes_are_available_alongside_legacy_paths(tmp_path: Path) -> None:
    client = ApiClient(create_app(tmp_path))
    project = client.post("/api/projects", json=project_payload()).json()

    created = client.post(f"/api/projects/{project['id']}/plans")
    assert created.status_code == 201
    plan_row = created.json()
    plan = plan_row["plan"]
    plan["hook"] = "通过复数领域路由更新开场钩子。"
    updated = client.patch(
        f"/api/projects/{project['id']}/plans/{plan_row['id']}",
        json=plan,
    )
    assert updated.status_code == 200
    assert updated.json()["plan"]["hook"] == plan["hook"]

    evaluation = client.post(f"/api/projects/{project['id']}/evaluations")
    assert evaluation.status_code == 201
    generation = client.post(f"/api/projects/{project['id']}/generations")
    assert generation.status_code == 201
    task_id = generation.json()["id"]
    assert (
        client.get(f"/api/projects/{project['id']}/generations/{task_id}").status_code
        == 200
    )


def test_initialize_migrates_legacy_project_assets(tmp_path: Path) -> None:
    db_path = tmp_path / "reel_director.sqlite3"
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        CREATE TABLE projects (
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
            visual_style TEXT NOT NULL,
            required_elements TEXT NOT NULL,
            negative_constraints TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE assets (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            filename TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            content_type TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            media_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        INSERT INTO projects VALUES (
            'legacy-project', '旧项目', '旧产品', '种草', '目标受众',
            '清晰', '核心卖点', '了解更多', 15, '9:16', '真实',
            '', '', 'draft', '2026-01-01T00:00:00+00:00',
            '2026-01-01T00:00:00+00:00'
        );
        INSERT INTO assets VALUES (
            'legacy-asset', 'legacy-project', 'old.png', 'old.png',
            'image/png', 'abc', 5, '{"status":"unavailable"}',
            '2026-01-01T00:00:00+00:00'
        );
        """
    )
    conn.commit()
    conn.close()

    client = ApiClient(create_app(tmp_path))
    project = client.get("/api/projects/legacy-project")
    assert project.status_code == 200
    assert project.json()["assets"][0]["id"] == "legacy-asset"
    assert project.json()["assets"][0]["role"] == "style"

    conn = sqlite3.connect(db_path)
    columns = {row[1] for row in conn.execute("PRAGMA table_info(assets)")}
    assert "project_id" not in columns
    assert "asset_type" in columns
    assert conn.execute("SELECT COUNT(*) FROM project_assets").fetchone()[0] == 1
    assert conn.execute("SELECT role FROM asset_roles").fetchall() == [("style",)]
    project_columns = {row[1] for row in conn.execute("PRAGMA table_info(projects)")}
    assert "platform" in project_columns
    assert conn.execute("PRAGMA user_version").fetchone()[0] == 10
    conn.close()

    # Repeated startup must not duplicate rows or infer a second relationship.
    client = ApiClient(create_app(tmp_path))
    reloaded = client.get("/api/projects/legacy-project").json()
    assert len(reloaded["assets"]) == 1
    assert reloaded["assets"][0]["source"] == "upload"
    assert "原始资产角色未记录" in reloaded["assets"][0]["description"]


def test_initialize_recovers_interrupted_legacy_table(tmp_path: Path) -> None:
    db_path = tmp_path / "reel_director.sqlite3"
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        CREATE TABLE projects (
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
            visual_style TEXT NOT NULL,
            required_elements TEXT NOT NULL,
            negative_constraints TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE assets_legacy (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            filename TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            content_type TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            media_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        INSERT INTO projects VALUES (
            'interrupted-project', '中断迁移项目', '产品', '发布', '目标受众',
            '清晰', '核心卖点', '了解更多', 15, '9:16', '真实',
            '', '', 'draft', '2026-01-01T00:00:00+00:00',
            '2026-01-01T00:00:00+00:00'
        );
        INSERT INTO assets_legacy VALUES (
            'interrupted-asset', 'interrupted-project', 'clip.mp4', 'clip.mp4',
            'video/mp4', 'def456', 10, '{"status":"unavailable"}',
            '2026-01-01T00:00:00+00:00'
        );
        """
    )
    conn.commit()
    conn.close()

    client = ApiClient(create_app(tmp_path))
    project = client.get("/api/projects/interrupted-project")
    assert project.status_code == 200
    assert project.json()["assets"][0]["id"] == "interrupted-asset"
    assert project.json()["assets"][0]["role"] == "reference_video"

    conn = sqlite3.connect(db_path)
    assert not conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'assets_legacy'"
    ).fetchone()
    assert conn.execute("SELECT COUNT(*) FROM assets").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM project_assets").fetchone()[0] == 1
    conn.close()
