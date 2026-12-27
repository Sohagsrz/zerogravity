"""Configuration loader/saver for ~/.zerogravity/config.yaml."""

from __future__ import annotations

from pathlib import Path
import yaml

from .models import ZeroGravityConfig

DEFAULT_CONFIG_DIR = Path.home() / ".zerogravity"
DEFAULT_CONFIG_PATH = DEFAULT_CONFIG_DIR / "config.yaml"


class ConfigManager:
    """Manages persistent ZeroGravity YAML configuration."""

    def __init__(self, config_path: Path | None = None) -> None:
        self.config_path = config_path or DEFAULT_CONFIG_PATH
        self._config: ZeroGravityConfig | None = None

    def load(self) -> ZeroGravityConfig:
        if not self.config_path.exists():
            cfg = ZeroGravityConfig()
            self.save(cfg)
            self._config = cfg
            return cfg

        raw = yaml.safe_load(self.config_path.read_text(encoding="utf-8")) or {}
        if raw.get("mcp_servers") is None:
            raw["mcp_servers"] = []
        cfg = ZeroGravityConfig.model_validate(raw)
        # Enforce hard 8192 token context cap and 11.5 GB RAM budget ceiling
        if cfg.models.num_ctx > 8192:
            cfg.models.num_ctx = 8192
        if cfg.models.max_ram_gb > 11.5:
            cfg.models.max_ram_gb = 11.5
        self._config = cfg
        return cfg

    def get(self) -> ZeroGravityConfig:
        if self._config is None:
            return self.load()
        return self._config

    def save(self, config: ZeroGravityConfig) -> ZeroGravityConfig:
        if config.models.num_ctx > 8192:
            config.models.num_ctx = 8192
        if config.models.max_ram_gb > 11.5:
            config.models.max_ram_gb = 11.5
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        data = config.model_dump(mode="json")
        self.config_path.write_text(
            yaml.safe_dump(data, sort_keys=False, default_flow_style=False),
            encoding="utf-8",
        )
        self._config = config
        return config
