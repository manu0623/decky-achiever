"""Backlog state: Steam client snapshot, manual/automatic status and exports.

The plugin frontend reads the complete app list from Steam's own UI store
(allAppsCollection + localGamesCollection) and sends it here. The backend
merges that snapshot with local Steam files (shortcuts, manifests, library
folders) and keeps a small persistent status/progress store.

Standard library only. No network access. No writes to Steam data.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from scanner import parse_text_vdf, scan

STATUS_ORDER = ["playing", "not_played", "backlog", "on_hold", "completed", "dropped"]
STATUS_LABELS = {
    "playing": "Playing",
    "not_played": "Not played",
    "backlog": "Backlog",
    "on_hold": "On hold",
    "completed": "Completed",
    "dropped": "Dropped",
}
VALID_STATUSES = set(STATUS_ORDER)
APP_TYPE_LABELS = {
    1: "Game",
    2: "App",
    4: "Tool",
    8: "Demo",
    2048: "Video",
    8192: "Soundtrack",
    65536: "Playtest",
}
RECENT_DAYS = 30


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _ci(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        return {}
    return {str(k).lower(): v for k, v in data.items()}


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _read_json(path: Path, default: Any) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return default


def _write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def _write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as handle:
        handle.write(text)
    os.replace(tmp, path)


def _short_path(path: Path) -> str:
    try:
        home = str(Path.home())
        raw = str(path)
        if raw.startswith(home):
            raw = "~" + raw[len(home):]
    except Exception:
        raw = str(path)
    return raw.replace("\\", "/")


def _load_local_history(root: Path, userdata_id: str | None) -> dict[int, dict[str, int]]:
    """Read playtime and last-played timestamps from localconfig.vdf."""
    if not userdata_id:
        return {}
    path = root / "userdata" / userdata_id / "config" / "localconfig.vdf"
    if not path.is_file():
        return {}
    try:
        parsed = parse_text_vdf(path.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return {}
    store = _ci(parsed.get("UserLocalConfigStore"))
    software = _ci(store.get("software"))
    valve = _ci(software.get("valve"))
    steam = _ci(valve.get("steam"))
    apps = _ci(steam.get("apps"))
    history: dict[int, dict[str, int]] = {}
    for key, info in apps.items():
        if not str(key).isdigit() or not isinstance(info, dict):
            continue
        fields = _ci(info)
        minutes = max(0, _to_int(fields.get("playtime")))
        last_played = max(0, _to_int(fields.get("lastplayed")))
        if minutes > 0 or last_played > 0:
            history[int(key)] = {"playtime": minutes, "last_played": last_played}
    return history


def _load_completed_achievements(root: Path, userdata_id: str | None, appids: set[int]) -> set[int]:
    """Return app IDs whose cached Steam achievements are all unlocked."""
    if not userdata_id:
        return set()
    cache_dir = root / "userdata" / userdata_id / "config" / "librarycache"
    if not cache_dir.is_dir():
        return set()
    completed: set[int] = set()
    for appid in appids:
        path = cache_dir / f"{appid}.json"
        if not path.is_file():
            continue
        try:
            raw = json.loads(path.read_text(encoding="utf-8", errors="replace"))
        except (OSError, ValueError):
            continue
        if not isinstance(raw, list):
            continue
        for item in raw:
            if not isinstance(item, list) or len(item) < 2 or item[0] != "achievements":
                continue
            payload = item[1] if isinstance(item[1], dict) else {}
            data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
            total = _to_int(data.get("nTotal"))
            achieved = _to_int(data.get("nAchieved"))
            if total > 0 and achieved >= total:
                completed.add(appid)
            break
    return completed


def _auto_status(playtime: int, last_played: int, completed: bool, now: float) -> str:
    if completed:
        return "completed"
    if playtime <= 0:
        return "not_played"
    if last_played > 0 and now - last_played <= RECENT_DAYS * 86400:
        return "playing"
    return "backlog"


def _context_source_label(game: dict[str, Any]) -> str:
    if game.get("source") == "steam":
        return "Steam"
    if game.get("source") == "rom":
        return "ROM (romm-tender)"
    kind = game.get("kind") or "Shortcut"
    return f"Non-Steam ({kind})"


def _playtime_text(minutes: int) -> str:
    if minutes <= 0:
        return "not played"
    if minutes >= 60:
        return f"{minutes / 60:.1f}h played"
    return f"{minutes}m played"


def _date_text(timestamp: int) -> str:
    if not timestamp:
        return ""
    try:
        return datetime.fromtimestamp(int(timestamp), timezone.utc).strftime("%Y-%m-%d")
    except (OverflowError, OSError, ValueError):
        return ""


def _md_escape(text: str) -> str:
    text = str(text).replace("\r", " ").replace("\n", " ").strip()
    for ch in ("\\", "*", "_", "`", "[", "]"):
        text = text.replace(ch, "\\" + ch)
    return text


def _render_markdown(all_games: list[dict[str, Any]], summary: dict[str, Any], exported_at: str) -> str:
    lines = [
        "# Steam Deck Backlog",
        "",
        f"- Exported: {exported_at}",
        f"- Games: {summary['all_games_total']} ({summary['steam_total']} Steam, {summary['shortcuts_total']} non-Steam)",
        f"- Installed: {summary['installed']}",
        f"- ROM shortcuts hidden: {summary['roms_total']}",
        "",
    ]
    for status in STATUS_ORDER:
        group = [game for game in all_games if game["status"] == status]
        if not group:
            continue
        lines.append(f"## {STATUS_LABELS[status]} ({len(group)})")
        lines.append("")
        for game in group:
            parts = [_playtime_text(game["playtime_minutes"])]
            played = _date_text(game["last_played"])
            if played:
                parts.append(f"last played {played}")
            parts.append(_context_source_label(game))
            if game.get("installed"):
                parts.append("installed")
            if game.get("status_auto"):
                parts.append("auto")
            lines.append(f"- **{_md_escape(game['name'])}** — " + " · ".join(parts))
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _render_csv(all_games: list[dict[str, Any]]) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(
        [
            "appid",
            "name",
            "source",
            "kind",
            "status",
            "manual",
            "playtime_minutes",
            "playtime_hours",
            "last_played",
            "installed",
            "size_bytes",
            "library",
            "tags",
        ]
    )
    for game in all_games:
        writer.writerow(
            [
                game["appid"],
                game["name"],
                game["source"],
                game.get("kind") or "",
                game["status"],
                "false" if game.get("status_auto") else "true",
                game["playtime_minutes"],
                f"{game['playtime_minutes'] / 60:.2f}",
                _date_text(game["last_played"]),
                "true" if game.get("installed") else "false",
                game.get("size_bytes") or 0,
                game.get("library_label") or "",
                "; ".join(game.get("tags") or []),
            ]
        )
    return out.getvalue()


class BacklogStore:
    def __init__(
        self,
        home: str | os.PathLike[str] | None = None,
        data_dir: str | os.PathLike[str] | None = None,
        export_dir: str | os.PathLike[str] | None = None,
    ) -> None:
        self.home = Path(home) if home is not None else Path.home()
        self.data_dir = Path(data_dir) if data_dir is not None else self.home / "homebrew" / "data" / "deck-companion" / "backlog"
        self.export_dir = Path(export_dir) if export_dir is not None else self.home / "Documents" / "Deck Companion"
        self.snapshot_path = self.data_dir / "steam_snapshot.json"
        self.progress_path = self.data_dir / "progress.json"
        self.meta_path = self.data_dir / "export_meta.json"
        self.markdown_path = self.export_dir / "backlog.md"
        self.csv_path = self.export_dir / "backlog.csv"

    # ------------------------------------------------------------------
    # Persistent data
    # ------------------------------------------------------------------

    def _load_snapshot(self) -> dict[str, Any]:
        raw = _read_json(self.snapshot_path, {})
        return raw if isinstance(raw, dict) else {}

    def _load_progress(self) -> dict[str, dict[str, Any]]:
        raw = _read_json(self.progress_path, {})
        games = raw.get("games") if isinstance(raw, dict) else None
        if not isinstance(games, dict):
            return {}
        out: dict[str, dict[str, Any]] = {}
        for key, value in games.items():
            if not isinstance(value, dict):
                continue
            status = str(value.get("status") or "")
            if status in VALID_STATUSES and value.get("manual"):
                out[str(key)] = {
                    "status": status,
                    "manual": True,
                    "updated_at": str(value.get("updated_at") or ""),
                }
        return out

    def _save_progress(self, progress: dict[str, dict[str, Any]]) -> None:
        _write_json(self.progress_path, {"version": 1, "games": progress})

    def sync_snapshot(self, apps: Any, installed_ids: Any = None) -> bool:
        """Save the Steam client's app list snapshot. Return True if it changed."""
        normalized: list[dict[str, Any]] = []
        seen: set[int] = set()
        if isinstance(apps, list):
            for raw in apps:
                if not isinstance(raw, dict):
                    continue
                appid = _to_int(raw.get("appid"))
                if appid <= 0 or appid in seen:
                    continue
                seen.add(appid)
                name = str(raw.get("name") or f"App {appid}").strip() or f"App {appid}"
                normalized.append(
                    {
                        "appid": appid,
                        "name": name,
                        "app_type": _to_int(raw.get("app_type")),
                        "canonical_type": _to_int(raw.get("canonical")),
                        "playtime": max(0, _to_int(raw.get("playtime"))),
                        "last_played": max(0, _to_int(raw.get("last_played"))),
                        "shortcut": bool(raw.get("shortcut")),
                        "size_bytes": max(0, _to_int(raw.get("size"))),
                    }
                )
        installed: list[int] = []
        if isinstance(installed_ids, list):
            for raw in installed_ids:
                appid = _to_int(raw)
                if appid > 0 and appid not in installed:
                    installed.append(appid)
        installed.sort()
        snapshot = {
            "synced_at": _now_iso(),
            "apps": normalized,
            "installed_ids": installed,
        }
        previous = self._load_snapshot()
        changed = previous.get("apps") != normalized or previous.get("installed_ids") != installed
        _write_json(self.snapshot_path, snapshot)
        return changed

    # ------------------------------------------------------------------
    # Status / state
    # ------------------------------------------------------------------

    def set_status(self, appid: Any, status: Any) -> dict[str, Any]:
        appid_int = _to_int(appid)
        if appid_int <= 0:
            raise ValueError("Invalid app ID")
        status_text = str(status or "")
        if status_text != "auto" and status_text not in VALID_STATUSES:
            raise ValueError("Invalid status")
        progress = self._load_progress()
        key = str(appid_int)
        if status_text == "auto":
            progress.pop(key, None)
        else:
            progress[key] = {"status": status_text, "manual": True, "updated_at": _now_iso()}
        self._save_progress(progress)
        return self.build_state(include_preview=False, write_export=True)

    def _ensure_exports(
        self, all_games: list[dict[str, Any]], summary: dict[str, Any], force: bool = False
    ) -> dict[str, Any]:
        signature_source = {
            "games": [
                (
                    game["appid"],
                    game["name"],
                    game["source"],
                    game.get("kind") or "",
                    game["status"],
                    bool(game.get("status_auto")),
                    game["playtime_minutes"],
                    game["last_played"],
                    bool(game.get("installed")),
                    game.get("size_bytes") or 0,
                    game.get("library_label") or "",
                    game.get("tags") or [],
                )
                for game in all_games
            ],
            "summary": summary,
        }
        signature = hashlib.sha1(
            json.dumps(signature_source, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ).hexdigest()
        meta = _read_json(self.meta_path, {})
        if not isinstance(meta, dict):
            meta = {}
        files_exist = self.markdown_path.is_file() and self.csv_path.is_file()
        if not force and meta.get("signature") == signature and files_exist and meta.get("exported_at"):
            exported_at = str(meta["exported_at"])
            return {
                "exported_at": exported_at,
                "markdown": _render_markdown(all_games, summary, exported_at),
                "csv": _render_csv(all_games),
                "markdown_path": _short_path(self.markdown_path),
                "csv_path": _short_path(self.csv_path),
                "export_dir": _short_path(self.export_dir),
                "changed": False,
            }

        exported_at = _now_iso()
        markdown = _render_markdown(all_games, summary, exported_at)
        csv_text = _render_csv(all_games)
        _write_text(self.markdown_path, markdown)
        _write_text(self.csv_path, csv_text)
        new_meta = {
            "signature": signature,
            "exported_at": exported_at,
            "markdown_path": _short_path(self.markdown_path),
            "csv_path": _short_path(self.csv_path),
            "games": summary["all_games_total"],
        }
        _write_json(self.meta_path, new_meta)
        return {
            "exported_at": exported_at,
            "markdown": markdown,
            "csv": csv_text,
            "markdown_path": _short_path(self.markdown_path),
            "csv_path": _short_path(self.csv_path),
            "export_dir": _short_path(self.export_dir),
            "changed": True,
        }

    def _build_game(
        self,
        appid: int,
        name: str,
        source: str,
        *,
        playtime: int,
        last_played: int,
        completed: bool,
        progress: dict[str, dict[str, Any]],
        now: float,
        installed: bool = False,
        size_bytes: int = 0,
        library_label: str = "",
        kind: str = "",
        tags: list[str] | None = None,
        app_type: int = 0,
        canonical_type: int = 0,
    ) -> dict[str, Any]:
        auto = _auto_status(playtime, last_played, completed, now)
        entry = progress.get(str(appid))
        if entry and entry.get("manual") and entry.get("status") in VALID_STATUSES:
            status = str(entry["status"])
            status_auto = False
        else:
            status = auto
            status_auto = True
        if source == "steam":
            type_label = APP_TYPE_LABELS.get(app_type) or APP_TYPE_LABELS.get(canonical_type) or "Game"
            if canonical_type == 1:
                type_label = "Game"
            kind_label = type_label
        elif source == "shortcut":
            kind_label = kind or "Shortcut"
        else:
            kind_label = "ROM"
        return {
            "appid": appid,
            "name": name,
            "source": source,
            "kind": kind_label,
            "app_type": app_type,
            "installed": bool(installed),
            "playtime_minutes": max(0, int(playtime)),
            "last_played": max(0, int(last_played)),
            "size_bytes": max(0, int(size_bytes)),
            "library_label": library_label,
            "tags": list(tags or []),
            "status": status,
            "status_auto": status_auto,
            "auto_status": auto,
        }

    def build_state(
        self,
        preview_format: str = "markdown",
        include_preview: bool = False,
        write_export: bool = True,
        force_write: bool = False,
        local_scan: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        local = local_scan if local_scan is not None else scan(home=self.home)
        root = Path(local["steam_root"])
        userdata_id = local["account"].get("userdata_id")
        snapshot = self._load_snapshot()
        snapshot_apps = snapshot.get("apps") if isinstance(snapshot.get("apps"), list) else []
        installed_ids = {_to_int(x) for x in (snapshot.get("installed_ids") or []) if _to_int(x) > 0}
        progress = self._load_progress()
        history = _load_local_history(root, userdata_id)

        scanner_games = {int(g["appid"]): g for g in local.get("games", []) if g.get("appid")}
        scanner_shortcuts = {int(s["appid"]): s for s in local.get("shortcuts", []) if s.get("appid")}
        scanner_roms = {int(r["appid"]): r for r in local.get("roms", []) if r.get("appid")}

        snapshot_by_id: dict[int, dict[str, Any]] = {}
        for item in snapshot_apps:
            if not isinstance(item, dict):
                continue
            appid = _to_int(item.get("appid"))
            if appid > 0:
                snapshot_by_id[appid] = item

        wanted_ids = set(scanner_games) | {appid for appid, item in snapshot_by_id.items() if not item.get("shortcut")}
        wanted_ids |= set(scanner_shortcuts) | set(scanner_roms)
        completed_ids = _load_completed_achievements(root, userdata_id, wanted_ids)
        now = time.time()

        steam_games: list[dict[str, Any]] = []
        if snapshot_by_id:
            for appid, item in snapshot_by_id.items():
                if item.get("shortcut"):
                    continue
                local_game = scanner_games.get(appid) or {}
                hist = history.get(appid) or {}
                playtime = max(_to_int(item.get("playtime")), _to_int(hist.get("playtime")))
                last_played = _to_int(item.get("last_played")) or _to_int(hist.get("last_played"))
                installed = (
                    appid in installed_ids
                    if installed_ids
                    else local_game.get("status") == "installed"
                )
                size_bytes = _to_int(local_game.get("size_bytes")) or _to_int(item.get("size_bytes"))
                library_label = str(local_game.get("library_label") or "")
                if installed and not library_label:
                    library_label = "Installed"
                steam_games.append(
                    self._build_game(
                        appid,
                        str(item.get("name") or f"App {appid}"),
                        "steam",
                        playtime=playtime,
                        last_played=last_played,
                        completed=appid in completed_ids,
                        progress=progress,
                        now=now,
                        installed=installed,
                        size_bytes=size_bytes,
                        library_label=library_label,
                        app_type=_to_int(item.get("app_type")),
                        canonical_type=_to_int(item.get("canonical_type")),
                    )
                )
        else:
            # Fallback before the frontend sends Steam's app list.
            for appid, game in scanner_games.items():
                hist = history.get(appid) or {}
                playtime = max(_to_int(game.get("playtime_minutes")), _to_int(hist.get("playtime")))
                steam_games.append(
                    self._build_game(
                        appid,
                        str(game.get("name") or f"App {appid}"),
                        "steam",
                        playtime=playtime,
                        last_played=_to_int(hist.get("last_played")),
                        completed=appid in completed_ids,
                        progress=progress,
                        now=now,
                        installed=game.get("status") == "installed",
                        size_bytes=_to_int(game.get("size_bytes")),
                        library_label=str(game.get("library_label") or ""),
                    )
                )

        shortcuts: list[dict[str, Any]] = []
        for appid, sc in scanner_shortcuts.items():
            item = snapshot_by_id.get(appid) or {}
            hist = history.get(appid) or {}
            shortcuts.append(
                self._build_game(
                    appid,
                    str(item.get("name") or sc.get("name") or f"Shortcut {appid}"),
                    "shortcut",
                    playtime=max(_to_int(item.get("playtime")), _to_int(hist.get("playtime"))),
                    last_played=_to_int(item.get("last_played")) or _to_int(hist.get("last_played")),
                    completed=False,
                    progress=progress,
                    now=now,
                    kind=str(sc.get("kind") or "Shortcut"),
                    tags=list(sc.get("tags") or []),
                )
            )

        roms: list[dict[str, Any]] = []
        for appid, rom in scanner_roms.items():
            item = snapshot_by_id.get(appid) or {}
            roms.append(
                self._build_game(
                    appid,
                    str(item.get("name") or rom.get("name") or f"ROM {appid}"),
                    "rom",
                    playtime=_to_int(item.get("playtime")),
                    last_played=_to_int(item.get("last_played")),
                    completed=False,
                    progress=progress,
                    now=now,
                    kind="ROM",
                    tags=list(rom.get("tags") or []),
                )
            )

        all_games = sorted(steam_games + shortcuts, key=lambda g: (g["name"].casefold(), g["appid"]))
        roms.sort(key=lambda g: (g["name"].casefold(), g["appid"]))

        status_counts = {status: 0 for status in STATUS_ORDER}
        for game in all_games:
            status_counts[game["status"]] = status_counts.get(game["status"], 0) + 1

        summary = {
            "all_games_total": len(all_games),
            "steam_total": len(steam_games),
            "shortcuts_total": len(shortcuts),
            "roms_total": len(roms),
            "installed": sum(1 for g in all_games if g["source"] == "steam" and g["installed"]),
            "status_counts": status_counts,
            "manual_total": sum(1 for g in all_games if not g["status_auto"]),
        }

        export_meta = self._ensure_exports(all_games, summary, force=force_write)
        fmt = "csv" if str(preview_format).lower() == "csv" else "markdown"
        preview_path = export_meta["csv_path"] if fmt == "csv" else export_meta["markdown_path"]
        preview: dict[str, Any] = {
            "format": fmt,
            "path": preview_path,
            "markdown_path": export_meta["markdown_path"],
            "csv_path": export_meta["csv_path"],
            "export_dir": export_meta["export_dir"],
            "exported_at": export_meta["exported_at"],
        }
        if include_preview:
            preview["text"] = export_meta[fmt]

        return {
            "scanned_at": local.get("scanned_at"),
            "last_synced_at": snapshot.get("synced_at"),
            "account": local.get("account", {}),
            "summary": summary,
            "games": all_games,
            "roms": roms,
            "preview": preview,
        }

    def get_export(self, fmt: str = "markdown", force_write: bool = False) -> dict[str, Any]:
        state = self.build_state(preview_format=fmt, include_preview=True, write_export=True, force_write=force_write)
        return state["preview"]
