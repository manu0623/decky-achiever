"""Read the local Steam library and shortcut list for Backlog Tracker.

Pure standard library. No network access. No writes to Steam data.
"""

from __future__ import annotations

import os
import struct
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

ROM_LAUNCHER_MARKERS = ("romm-tender",)
STEAM_ID64_BASE = 76561197960265728


# ---------------------------------------------------------------------------
# Text VDF
# ---------------------------------------------------------------------------


def _tokenize_text_vdf(text: str) -> Iterator[Any]:
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if c in " \t\r\n":
            i += 1
            continue
        if c == "/" and i + 1 < n and text[i + 1] == "/":
            j = text.find("\n", i)
            i = n if j == -1 else j + 1
            continue
        if c == "{":
            yield "{"
            i += 1
            continue
        if c == "}":
            yield "}"
            i += 1
            continue
        if c == '"':
            i += 1
            buf: list[str] = []
            while i < n:
                ch = text[i]
                if ch == "\\" and i + 1 < n:
                    nxt = text[i + 1]
                    if nxt == "n":
                        buf.append("\n")
                    elif nxt == "t":
                        buf.append("\t")
                    else:
                        buf.append(nxt)
                    i += 2
                    continue
                if ch == '"':
                    i += 1
                    break
                buf.append(ch)
                i += 1
            yield ("str", "".join(buf))
            continue
        j = i
        while j < n and text[j] not in ' \t\r\n{}"':
            j += 1
        yield ("str", text[i:j])
        i = j


def parse_text_vdf(text: str) -> dict[str, Any]:
    tokens = list(_tokenize_text_vdf(text))

    def parse_map(pos: int) -> tuple[dict[str, Any], int]:
        out: dict[str, Any] = {}
        while pos < len(tokens):
            tok = tokens[pos]
            if tok == "}":
                return out, pos + 1
            if tok == "{":
                pos += 1
                continue
            if not isinstance(tok, tuple):
                pos += 1
                continue
            key = tok[1]
            pos += 1
            if pos < len(tokens) and tokens[pos] == "{":
                val, pos = parse_map(pos + 1)
                out[key] = val
            elif pos < len(tokens) and isinstance(tokens[pos], tuple):
                out[key] = tokens[pos][1]
                pos += 1
            else:
                out[key] = ""
        return out, pos

    result, _ = parse_map(0)
    return result


def _get_ci(data: dict[str, Any], key: str, default: Any = None) -> Any:
    if key in data:
        return data[key]
    lower = key.lower()
    for k, value in data.items():
        if str(k).lower() == lower:
            return value
    return default


def _read_text(path: Path) -> str:
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        return handle.read()


# ---------------------------------------------------------------------------
# Binary VDF (shortcuts.vdf)
# ---------------------------------------------------------------------------


def parse_binary_vdf(data: bytes) -> dict[str, Any]:
    pos = 0
    n = len(data)

    def read_cstr() -> str:
        nonlocal pos
        end = data.find(b"\x00", pos)
        if end == -1:
            end = n
        raw = data[pos:end]
        pos = min(end + 1, n)
        return raw.decode("utf-8", errors="replace")

    def parse_map() -> dict[str, Any]:
        nonlocal pos
        out: dict[str, Any] = {}
        while pos < n:
            kind = data[pos]
            pos += 1
            if kind == 0x08:
                return out
            key = read_cstr()
            if kind == 0x00:
                out[key] = parse_map()
            elif kind == 0x01:
                out[key] = read_cstr()
            elif kind == 0x02:
                if pos + 4 > n:
                    return out
                out[key] = struct.unpack_from("<i", data, pos)[0]
                pos += 4
            elif kind == 0x03:
                if pos + 4 > n:
                    return out
                out[key] = struct.unpack_from("<f", data, pos)[0]
                pos += 4
            elif kind == 0x04:
                pos += 4
                out[key] = None
            elif kind == 0x05:
                end = pos
                while end + 1 < n and data[end : end + 2] != b"\x00\x00":
                    end += 2
                out[key] = data[pos:end].decode("utf-16-le", errors="replace")
                pos = min(end + 2, n)
            elif kind == 0x06:
                out[key] = data[pos : pos + 4].hex()
                pos += 4
            elif kind == 0x07:
                if pos + 8 > n:
                    return out
                out[key] = struct.unpack_from("<Q", data, pos)[0]
                pos += 8
            elif kind == 0x0A:
                if pos + 8 > n:
                    return out
                out[key] = struct.unpack_from("<q", data, pos)[0]
                pos += 8
            else:
                return out
        return out

    if not data or data[0] != 0x00:
        raise ValueError("Not a binary VDF file")
    pos = 1
    root_key = read_cstr()
    body = parse_map()
    return {root_key: body} if root_key else body


def load_shortcuts(path: Path) -> list[dict[str, Any]]:
    if not path.is_file() or path.stat().st_size == 0:
        return []
    parsed = parse_binary_vdf(path.read_bytes())
    root = _get_ci(parsed, "shortcuts", parsed)
    if not isinstance(root, dict):
        return []
    entries: list[dict[str, Any]] = []
    for key in sorted(root.keys(), key=lambda k: (len(str(k)), str(k))):
        item = root[key]
        if isinstance(item, dict):
            entries.append(item)
    return entries


# ---------------------------------------------------------------------------
# Steam discovery helpers
# ---------------------------------------------------------------------------


def _ci_dict(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        return {}
    return {str(k).lower(): v for k, v in data.items()}


def _clean_value(value: Any) -> str:
    return str(value or "").strip().strip('"').strip()


def classify_shortcut(entry: dict[str, Any]) -> tuple[bool, str]:
    """Return (is_rom, kind) for one shortcuts.vdf entry."""
    fields = _ci_dict(entry)
    exe = _clean_value(fields.get("exe"))
    start_dir = _clean_value(fields.get("startdir"))
    launch = _clean_value(fields.get("launchoptions"))
    name = _clean_value(fields.get("appname") or fields.get("name"))
    tags = fields.get("tags")
    tag_text = ""
    if isinstance(tags, dict):
        tag_text = " ".join(str(v) for v in tags.values())
    elif isinstance(tags, list):
        tag_text = " ".join(str(v) for v in tags)
    combined = " ".join((name, exe, start_dir, launch, tag_text)).lower()
    is_rom = any(marker.lower() in combined for marker in ROM_LAUNCHER_MARKERS)

    exe_lower = exe.lower()
    if exe_lower.endswith(".appimage"):
        kind = "AppImage"
    elif exe_lower.endswith(".sh"):
        kind = "Shell script"
    else:
        kind = "Other"
    return is_rom, kind


def shortcut_record(entry: dict[str, Any]) -> dict[str, Any]:
    fields = _ci_dict(entry)
    raw_appid = fields.get("appid", entry.get("AppId", 0))
    try:
        appid = int(raw_appid) & 0xFFFFFFFF
    except (TypeError, ValueError):
        appid = 0
    name = _clean_value(fields.get("appname") or fields.get("name")) or "Unnamed shortcut"
    tags_raw = fields.get("tags")
    tags: list[str] = []
    if isinstance(tags_raw, dict):
        tags = [str(v) for v in tags_raw.values() if str(v)]
    elif isinstance(tags_raw, list):
        tags = [str(v) for v in tags_raw if str(v)]
    is_rom, kind = classify_shortcut(entry)
    return {
        "appid": appid,
        "name": name,
        "kind": kind,
        "is_rom": is_rom,
        "tags": tags,
    }


def find_steam_root(home: str | os.PathLike[str] | None = None) -> Path:
    home_path = Path(home) if home is not None else Path.home()
    candidates = [
        home_path / ".local" / "share" / "Steam",
        home_path / ".steam" / "steam",
        home_path / ".var" / "app" / "com.valvesoftware.Steam" / ".local" / "share" / "Steam",
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def _load_login_users(steam_root: Path) -> list[dict[str, Any]]:
    path = steam_root / "config" / "loginusers.vdf"
    if not path.is_file():
        return []
    try:
        parsed = parse_text_vdf(_read_text(path))
    except OSError:
        return []
    users = _get_ci(parsed, "users", parsed)
    if not isinstance(users, dict):
        return []
    result: list[dict[str, Any]] = []
    for steamid, info in users.items():
        fields = _ci_dict(info)
        result.append(
            {
                "steamid": str(steamid),
                "account_name": fields.get("accountname"),
                "most_recent": str(fields.get("mostrecent", "0")) == "1"
                or fields.get("mostrecent") is True,
            }
        )
    return result


def _account_id_from_steamid64(steamid: str) -> str | None:
    try:
        return str(int(steamid) - STEAM_ID64_BASE)
    except (TypeError, ValueError):
        return None


def find_active_user(steam_root: Path) -> tuple[str | None, str | None]:
    """Return (userdata_id, account_name)."""
    userdata = steam_root / "userdata"
    candidates: list[Path] = []
    if userdata.is_dir():
        candidates = [p for p in userdata.iterdir() if p.is_dir() and p.name.isdigit()]
    users = _load_login_users(steam_root)

    name_by_id: dict[str, str] = {}
    for user in users:
        account_id = _account_id_from_steamid64(user["steamid"])
        if account_id and user.get("account_name"):
            name_by_id[account_id] = str(user["account_name"])

    existing = {p.name for p in candidates}
    for user in sorted(users, key=lambda u: not u.get("most_recent")):
        account_id = _account_id_from_steamid64(user["steamid"])
        if account_id and account_id in existing:
            return account_id, name_by_id.get(account_id)

    if candidates:
        def score(path: Path) -> tuple[int, int, float]:
            shortcuts = path / "config" / "shortcuts.vdf"
            if shortcuts.is_file():
                st = shortcuts.stat()
                return (1, st.st_size, st.st_mtime)
            return (0, 0, 0.0)

        chosen = max(candidates, key=score)
        return chosen.name, name_by_id.get(chosen.name)

    return None, None


def load_playtime(localconfig_path: Path) -> dict[int, int]:
    if not localconfig_path.is_file():
        return {}
    try:
        parsed = parse_text_vdf(_read_text(localconfig_path))
    except OSError:
        return {}
    store = _ci_dict(_get_ci(parsed, "UserLocalConfigStore", parsed))
    software = _ci_dict(store.get("software"))
    valve = _ci_dict(software.get("valve"))
    steam = _ci_dict(valve.get("steam"))
    apps = _ci_dict(steam.get("apps"))
    playtime: dict[int, int] = {}
    for appid_key, info in apps.items():
        if not str(appid_key).isdigit() or not isinstance(info, dict):
            continue
        fields = _ci_dict(info)
        raw = fields.get("playtime")
        try:
            minutes = int(raw) if raw is not None else 0
        except (TypeError, ValueError):
            minutes = 0
        if minutes > 0:
            playtime[int(appid_key)] = minutes
    return playtime


def _parse_appmanifest(path: Path) -> dict[str, Any] | None:
    try:
        parsed = parse_text_vdf(_read_text(path))
    except OSError:
        return None
    state = _ci_dict(_get_ci(parsed, "AppState", parsed))
    name = state.get("name")
    if name is None:
        return None
    try:
        appid = int(state.get("appid", 0))
    except (TypeError, ValueError):
        appid = 0
    if appid == 0:
        stem = path.stem
        digits = stem.replace("appmanifest_", "")
        if digits.isdigit():
            appid = int(digits)
    try:
        size = int(state.get("sizeofondisk", 0) or 0)
    except (TypeError, ValueError):
        size = 0
    return {"appid": appid, "name": str(name), "size_bytes": size}


def load_library_folders(steam_root: Path) -> list[dict[str, Any]]:
    vdf_path = steam_root / "steamapps" / "libraryfolders.vdf"
    libraries: list[dict[str, Any]] = []
    if vdf_path.is_file():
        try:
            parsed = parse_text_vdf(_read_text(vdf_path))
        except OSError:
            parsed = {}
        folder = _get_ci(parsed, "libraryfolders", parsed)
        if isinstance(folder, dict):
            def order(item: tuple[str, Any]) -> tuple[int, Any]:
                key = str(item[0])
                return (0, int(key)) if key.isdigit() else (1, key)

            for _, value in sorted(folder.items(), key=order):
                if isinstance(value, str):
                    if value:
                        libraries.append({"path": Path(value), "label": "", "apps": {}})
                    continue
                if not isinstance(value, dict):
                    continue
                fields = _ci_dict(value)
                raw_path = fields.get("path")
                if not raw_path:
                    continue
                apps_raw = fields.get("apps")
                apps: dict[int, int] = {}
                if isinstance(apps_raw, dict):
                    for app_key, size_raw in apps_raw.items():
                        if str(app_key).isdigit():
                            try:
                                apps[int(app_key)] = int(size_raw)
                            except (TypeError, ValueError):
                                apps[int(app_key)] = 0
                libraries.append(
                    {
                        "path": Path(str(raw_path)),
                        "label": str(fields.get("label") or "").strip(),
                        "apps": apps,
                    }
                )
    if not libraries:
        libraries.append({"path": steam_root, "label": "", "apps": {}})
    return libraries


def scan(
    home: str | os.PathLike[str] | None = None,
    steam_root: str | os.PathLike[str] | None = None,
    userdata_id: str | None = None,
) -> dict[str, Any]:
    home_path = Path(home) if home is not None else Path.home()
    root = Path(steam_root) if steam_root is not None else find_steam_root(home_path)

    if userdata_id is None:
        active_id, account_name = find_active_user(root)
    else:
        active_id = str(userdata_id)
        account_name = None
        for user in _load_login_users(root):
            if _account_id_from_steamid64(user["steamid"]) == active_id:
                account_name = user.get("account_name")
                break

    localconfig_path = (
        root / "userdata" / active_id / "config" / "localconfig.vdf"
        if active_id
        else root / "__missing__"
    )
    shortcuts_path = (
        root / "userdata" / active_id / "config" / "shortcuts.vdf"
        if active_id
        else None
    )
    playtimes = load_playtime(localconfig_path)

    libraries_out: list[dict[str, Any]] = []
    games: list[dict[str, Any]] = []

    for lib in load_library_folders(root):
        lib_path: Path = lib["path"]
        steamapps = lib_path / "steamapps"
        mounted = steamapps.is_dir()
        label = lib["label"] or lib_path.name or str(lib_path)

        manifests: dict[int, dict[str, Any]] = {}
        if mounted:
            for manifest_path in sorted(steamapps.glob("appmanifest_*.acf")):
                manifest = _parse_appmanifest(manifest_path)
                if manifest and manifest["appid"]:
                    manifests[manifest["appid"]] = manifest

        app_ids = set(lib["apps"].keys()) | set(manifests.keys())
        installed_count = 0
        for appid in sorted(app_ids):
            vdf_size = int(lib["apps"].get(appid, 0) or 0)
            if not mounted:
                status = "not_mounted"
                name = None
                size_bytes = vdf_size
            elif appid in manifests:
                status = "installed"
                name = manifests[appid]["name"]
                size_bytes = manifests[appid]["size_bytes"] or vdf_size
                installed_count += 1
            else:
                status = "not_installed"
                name = None
                size_bytes = vdf_size
            games.append(
                {
                    "appid": appid,
                    "name": name,
                    "status": status,
                    "library_label": label,
                    "size_bytes": size_bytes,
                    "playtime_minutes": int(playtimes.get(appid, 0)),
                }
            )

        libraries_out.append(
            {
                "path": str(lib_path),
                "label": label,
                "mounted": mounted,
                "app_count": len(app_ids),
                "installed_count": installed_count,
            }
        )

    raw_shortcuts: list[dict[str, Any]] = []
    if shortcuts_path is not None:
        try:
            raw_shortcuts = load_shortcuts(shortcuts_path)
        except (OSError, ValueError):
            raw_shortcuts = []
    shortcut_records = [shortcut_record(entry) for entry in raw_shortcuts]
    shortcuts = [item for item in shortcut_records if not item["is_rom"]]
    roms = [item for item in shortcut_records if item["is_rom"]]

    summary = {
        "steam_library_total": len(games),
        "steam_installed": sum(1 for g in games if g["status"] == "installed"),
        "steam_not_installed": sum(1 for g in games if g["status"] == "not_installed"),
        "steam_on_unmounted_drives": sum(1 for g in games if g["status"] == "not_mounted"),
        "shortcuts_total": len(shortcut_records),
        "non_steam_shortcuts": len(shortcuts),
        "rom_shortcuts": len(roms),
        "libraries_total": len(libraries_out),
        "libraries_mounted": sum(1 for lib in libraries_out if lib["mounted"]),
    }

    return {
        "scanned_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "steam_root": str(root),
        "account": {
            "userdata_id": active_id,
            "account_name": account_name,
            "shortcuts_path": str(shortcuts_path) if shortcuts_path is not None else None,
        },
        "summary": summary,
        "libraries": libraries_out,
        "games": games,
        "shortcuts": shortcuts,
        "roms": roms,
    }
