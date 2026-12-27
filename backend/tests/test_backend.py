"""Unit and integration tests for ZeroGravity backend."""

from __future__ import annotations

from pathlib import Path
from fastapi.testclient import TestClient

from app.config import ConfigManager
from app.llm.ollama_client import OllamaModelManager, extract_think_blocks
from app.models import ModelConfig, ZeroGravityConfig
from app.tools.artifact_engine import ArtifactEngine
from app.tools.filesystem_engine import FilesystemEngine


def test_config_enforces_ram_and_ctx_limits(tmp_path: Path) -> None:
    cfg_path = tmp_path / "config.yaml"
    mgr = ConfigManager(cfg_path)
    cfg = ZeroGravityConfig(
        models=ModelConfig(num_ctx=32768, max_ram_gb=16.0),
    )
    saved = mgr.save(cfg)
    assert saved.models.num_ctx == 8192
    assert saved.models.max_ram_gb == 11.5

    reloaded = mgr.load()
    assert reloaded.models.num_ctx == 8192
    assert reloaded.models.max_ram_gb == 11.5


def test_filesystem_checkpoint_and_rollback(tmp_path: Path) -> None:
    fs = FilesystemEngine(tmp_path)
    fs.write_file("hello.txt", "v1\n")
    sha = fs.create_checkpoint("initial")
    assert sha is not None

    fs.patch_file("hello.txt", "v1", "v2")
    assert fs.read_file("hello.txt") == "v2"

    fs.write_file("extra.txt", "unwanted")
    assert fs.rollback_checkpoint(sha) is True
    assert fs.read_file("hello.txt") == "v1"
    assert not (tmp_path / "extra.txt").exists()


def test_filesystem_search_and_artifacts(tmp_path: Path) -> None:
    fs = FilesystemEngine(tmp_path)
    fs.write_file("src/app.py", "def greet():\n    return 'ZeroGravity'\n")
    hits = fs.search("ZeroGravity")
    assert len(hits) == 1
    assert hits[0]["file"] == "src/app.py"
    assert hits[0]["line"] == 2

    artifacts = ArtifactEngine(tmp_path)
    artifacts.write_artifact("plan.md", "# Plan\n- Step 1")
    artifacts.add_comment("plan.md", 2, "- Step 1", "Make it async")
    assert "Step 1" in artifacts.read_artifact("plan.md")
    assert len(artifacts.get_comments()) == 1


def test_think_extraction_and_context_compression() -> None:
    raw = "<think>Analyzing workspace...</think>\n# Final Plan\nDone."
    thoughts, cleaned = extract_think_blocks(raw)
    assert thoughts == ["Analyzing workspace..."]
    assert cleaned == "# Final Plan\nDone."

    mgr = OllamaModelManager(ModelConfig(num_ctx=8192))
    huge_msgs = [{"role": "system", "content": "sys"}] + [
        {"role": "user", "content": "x" * 4000} for _ in range(12)
    ]
    compressed, tokens = mgr.compress_messages(huge_msgs, completed_summary="Task 1 done")
    assert tokens <= 8192
    assert compressed[0]["role"] == "system"
    assert any("Rolling Context Summary" in m["content"] for m in compressed if m["role"] == "system")


def test_fastapi_health_and_files(tmp_path: Path) -> None:
    from app.main import app, orchestrator

    orchestrator.switch_workspace(str(tmp_path))
    orchestrator.fs.write_file("README.md", "# Test")

    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    files_res = client.get("/api/files")
    assert files_res.status_code == 200
    assert "README.md" in files_res.json()["files"]

    proj_res = client.post("/api/projects", json={"name": "DemoProj", "path": str(tmp_path)})
    assert proj_res.status_code == 200
    pid = proj_res.json()["project"]["id"]

    conv_res = client.post("/api/conversations", json={"project_id": pid, "title": "First Chat"})
    assert conv_res.status_code == 200
    assert conv_res.json()["conversation"]["title"] == "First Chat"
