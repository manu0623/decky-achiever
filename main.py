"""Achiever backend: Backlog Tracker, Achievement Guide and Checklist."""

from __future__ import annotations

import json
import logging
import os
import sys
from pathlib import Path
from typing import Any, Dict

import decky

PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))
PY_MODULES = os.path.join(PLUGIN_DIR, "py_modules")
if PY_MODULES not in sys.path:
    sys.path.insert(0, PY_MODULES)

from backlog import BacklogStore
from checklist import ChecklistStore
from guide import GuideStore
from scanner import scan as scan_library

logger = logging.getLogger("Achiever")

SETTINGS_DIR = Path(decky.DECKY_PLUGIN_SETTINGS_DIR)
RUNTIME_DIR = Path(decky.DECKY_PLUGIN_RUNTIME_DIR)


def _export_dir() -> Path:
    try:
        return Path.home() / "Documents" / "Deck Companion"
    except Exception:
        return SETTINGS_DIR / "exports"


def _read_json_file(path: Path, default: Any) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:
        return default


def _write_json_file(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    with open(temp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, separators=(",", ":"))
    os.replace(temp, path)


def _migrate_old_backlog(new_dir: Path) -> None:
    """Copy manual statuses and snapshot from the old Backlog Tracker data."""
    try:
        home = Path.home()
    except Exception:
        return
    old_dir = home / "homebrew" / "data" / "backlog-tracker"
    if not old_dir.is_dir():
        return
    old_snapshot = old_dir / "steam_snapshot.json"
    new_snapshot = new_dir / "steam_snapshot.json"
    if old_snapshot.is_file() and not new_snapshot.is_file():
        raw = _read_json_file(old_snapshot, {})
        if isinstance(raw, dict) and raw:
            _write_json_file(new_snapshot, raw)
    old_progress = _read_json_file(old_dir / "progress.json", {})
    old_games = old_progress.get("games") if isinstance(old_progress, dict) else None
    if not isinstance(old_games, dict) or not old_games:
        return
    new_progress = _read_json_file(new_dir / "progress.json", {})
    new_games = new_progress.get("games") if isinstance(new_progress, dict) else None
    if not isinstance(new_games, dict):
        new_games = {}
    merged: Dict[str, Any] = {}
    for key, value in old_games.items():
        if isinstance(value, dict) and value.get("manual"):
            merged[str(key)] = value
    for key, value in new_games.items():
        if isinstance(value, dict) and value.get("manual"):
            merged[str(key)] = value
    if merged != new_games:
        _write_json_file(new_dir / "progress.json", {"version": 1, "games": merged})


class Plugin:
    def __init__(self):
        _migrate_old_backlog(SETTINGS_DIR / "backlog")
        self.store = BacklogStore(
            data_dir=SETTINGS_DIR / "backlog",
            export_dir=_export_dir(),
        )
        self.guide = GuideStore(
            settings_path=SETTINGS_DIR / "guide" / "settings.json",
            cache_path=RUNTIME_DIR / "guide" / "cache.json",
            log=lambda message: logger.info(message),
        )
        try:
            legacy_checklist = Path.home() / "homebrew" / "settings" / "kh-checklist" / "settings.json"
        except Exception:
            legacy_checklist = None
        self.checklist = ChecklistStore(
            bundled_dir=Path(PLUGIN_DIR) / "checklist_lists",
            runtime_dir=RUNTIME_DIR,
            data_dir=SETTINGS_DIR / "checklist",
            legacy_settings_path=legacy_checklist,
            log=lambda message: logger.warning(message),
        )

    async def _main(self):
        self.guide.load()
        logger.info(
            "Achiever ready (Gemini key %s)",
            "set" if (self.guide._settings.get("api_key") or "").strip() else "not set",
        )

    async def _unload(self):
        logger.info("Achiever unloaded")

    async def _uninstall(self):
        pass

    # ------------------------------------------------------------------
    # Backlog Tracker
    # ------------------------------------------------------------------

    async def scan(self):
        try:
            return {"ok": True, "data": scan_library()}
        except Exception as exc:
            logger.exception("Backlog scan failed")
            return {"ok": False, "error": str(exc)}

    async def get_state(self, preview_format="markdown", include_preview=False):
        try:
            state = self.store.build_state(
                preview_format=str(preview_format or "markdown"),
                include_preview=bool(include_preview),
                write_export=True,
            )
            return {"ok": True, "data": state}
        except Exception as exc:
            logger.exception("Backlog get_state failed")
            return {"ok": False, "error": str(exc)}

    async def sync_steam_apps(self, apps=None, installed_ids=None):
        try:
            changed = self.store.sync_snapshot(apps, installed_ids)
            state = self.store.build_state(include_preview=False, write_export=True)
            return {
                "ok": True,
                "data": {
                    "changed": changed,
                    "summary": state["summary"],
                    "synced_at": state["last_synced_at"],
                },
            }
        except Exception as exc:
            logger.exception("Backlog sync failed")
            return {"ok": False, "error": str(exc)}

    async def set_status(self, appid=None, status=None, preview_format="markdown"):
        try:
            state = self.store.set_status(appid, status)
            return {"ok": True, "data": state}
        except Exception as exc:
            logger.exception("Backlog set_status failed")
            return {"ok": False, "error": str(exc)}

    async def get_export(self, fmt="markdown"):
        try:
            preview = self.store.get_export(fmt=str(fmt or "markdown"), force_write=False)
            return {"ok": True, "data": preview}
        except Exception as exc:
            logger.exception("Backlog get_export failed")
            return {"ok": False, "error": str(exc)}

    async def export_now(self, fmt="markdown"):
        try:
            preview = self.store.get_export(fmt=str(fmt or "markdown"), force_write=True)
            return {"ok": True, "data": preview}
        except Exception as exc:
            logger.exception("Backlog export_now failed")
            return {"ok": False, "error": str(exc)}

    # ------------------------------------------------------------------
    # Achievement Guide
    # ------------------------------------------------------------------

    async def get_settings(self) -> Dict[str, Any]:
        return self.guide.get_settings()

    async def save_settings(self, api_key: str = "", model: str = "") -> Dict[str, Any]:
        return self.guide.save_settings(api_key=api_key, model=model)

    async def ask_guide(
        self,
        appid: int,
        achievement_id: str,
        game: str,
        achievement: str,
        description: str = "",
        refresh: bool = False,
    ) -> Dict[str, Any]:
        return await self.guide.ask_guide(
            appid, achievement_id, game, achievement, description, refresh
        )

    # ------------------------------------------------------------------
    # Checklist
    # ------------------------------------------------------------------

    async def get_checklist(self, appid=0, list_id=""):
        try:
            return {"ok": True, "data": self.checklist.get_checklist(appid, list_id)}
        except Exception as exc:
            logger.exception("Checklist get_checklist failed")
            return {"ok": False, "error": str(exc)}

    async def toggle_check(self, list_id="", item_id=""):
        try:
            return self.checklist.toggle_check(list_id, item_id)
        except Exception as exc:
            logger.exception("Checklist toggle_check failed")
            return {"ok": False, "error": str(exc)}

    async def set_checklist_slot(self, appid=0, list_id="", slot=1):
        try:
            return {"ok": True, "data": self.checklist.set_slot(appid, list_id, slot)}
        except Exception as exc:
            logger.exception("Checklist set_slot failed")
            return {"ok": False, "error": str(exc)}

    async def update_checklist_lists(self):
        try:
            return self.checklist.sync_lists()
        except Exception as exc:
            logger.exception("Checklist update failed")
            return {"ok": False, "count": 0, "error": str(exc)}

    async def reset_checklist_lists(self):
        try:
            return self.checklist.reset_lists()
        except Exception as exc:
            logger.exception("Checklist reset failed")
            return {"ok": False, "removed": 0, "games": 0, "error": str(exc)}

    async def check_checklist_updates(self, force=False):
        try:
            return self.checklist.check_updates(force)
        except Exception as exc:
            logger.exception("Checklist update check failed")
            return {"available": False, "error": str(exc)}

    async def search_checklist_games(self, query="", limit=20):
        try:
            return self.checklist.search_games(query, limit)
        except Exception as exc:
            logger.exception("Checklist search failed")
            return {"games": [], "total": 0, "error": str(exc)}

    async def get_checklist_list_status(self, appid=0):
        try:
            return self.checklist.list_status(appid)
        except Exception as exc:
            logger.exception("Checklist list status failed")
            return {"total": 0, "ready": 0, "running": [], "error": str(exc)}

    async def get_checklist_library(self, appids=None):
        try:
            return self.checklist.library_games(appids)
        except Exception as exc:
            logger.exception("Checklist library failed")
            return []

    async def list_appids(self):
        try:
            return self.checklist.list_appids()
        except Exception as exc:
            logger.exception("Checklist list_appids failed")
            return []
