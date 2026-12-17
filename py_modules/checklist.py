"""Checklist lists, save-file reading and manual ticks for Achiever.

The save-file readers come from the old Checklist plugin (kh-checklist).
The list files come from the Achiever repository
(manu0623/decky-achiever). The backend reads save files only; it never
writes to game data.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

import kh_save as kh
from guide import _get_ssl_context

LISTS_BASE_URL = "https://raw.githubusercontent.com/manu0623/decky-achiever/main"
UPDATE_CHECK_SECONDS = 600


def _read_json(path: Path, default: Any) -> Any:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, type(default)) else default
    except Exception:
        return default


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    with open(temp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, separators=(",", ":"))
    os.replace(temp, path)


def _fetch_text(url: str, timeout: int = 20) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "decky-achiever"})
    with urllib.request.urlopen(request, timeout=timeout, context=_get_ssl_context()) as response:
        return response.read().decode("utf-8")


def _http_json(url: str, timeout: int = 20) -> Any:
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "decky-achiever", "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout, context=_get_ssl_context()) as response:
        return json.loads(response.read().decode("utf-8"))


def _github_commit(base: str) -> Optional[Dict[str, Any]]:
    match = re.match(r"https?://raw\.githubusercontent\.com/([^/]+)/([^/]+)/([^/]+)", base or "")
    if not match:
        return None
    owner, repo, ref = match.groups()
    url = "https://api.github.com/repos/%s/%s/commits/%s" % (
        owner,
        repo,
        urllib.parse.quote(ref, safe=""),
    )
    data = _http_json(url)
    return {"sha": data.get("sha")} if isinstance(data, dict) else None


def _remote_index_doc(base: str) -> Any:
    problem = None
    for folder in ("", "lists/"):
        try:
            return _http_json(base + "/" + folder + "index.json")
        except urllib.error.HTTPError as error:
            problem = "404" if error.code == 404 else "HTTP %s" % error.code
        except Exception as error:  # noqa: BLE001 - report the last problem
            problem = str(error)
    raise RuntimeError(problem or "cannot read index.json")


class ChecklistStore:
    def __init__(
        self,
        bundled_dir: Path,
        runtime_dir: Path,
        data_dir: Path,
        legacy_settings_path: Optional[Path] = None,
        log: Optional[Any] = None,
    ) -> None:
        self.bundled_dir = Path(bundled_dir)
        self.download_dir = Path(runtime_dir) / "checklist_lists"
        self.data_dir = Path(data_dir)
        self.settings_path = self.data_dir / "checklist_settings.json"
        self.legacy_manual_path = self.data_dir / "checklist_manual.json"
        self.legacy_settings_path = Path(legacy_settings_path) if legacy_settings_path else None
        self._update_cache: Dict[str, Any] = {"base": None, "at": 0.0, "result": None}
        if log is not None:
            kh.set_log_warning(log)
        self._settings: Dict[str, Any] = {}
        self._load_settings()

    # ------------------------------------------------------------------
    # Settings and migration
    # ------------------------------------------------------------------

    def _load_settings(self) -> None:
        if self.settings_path.is_file():
            raw = _read_json(self.settings_path, {})
            self._settings = dict(raw) if isinstance(raw, dict) else {}
        else:
            self._settings = {}
            legacy = _read_json(self.legacy_settings_path, {}) if self.legacy_settings_path else {}
            if isinstance(legacy, dict):
                for key, value in legacy.items():
                    if str(key).startswith(("slot_", "manual_", "list_")):
                        self._settings[str(key)] = value
            # Import manual ticks saved by an earlier Deck Companion build.
            old_manual = _read_json(self.legacy_manual_path, {})
            items = old_manual.get("items") if isinstance(old_manual, dict) else None
            if isinstance(items, dict):
                for key, value in items.items():
                    if not value or ":" not in str(key):
                        continue
                    list_id, item_id = str(key).split(":", 1)
                    setting_key = "manual_%s" % list_id
                    ticked = [str(v) for v in (self._settings.get(setting_key) or [])]
                    if item_id not in ticked:
                        ticked.append(item_id)
                    self._settings[setting_key] = ticked
            self._save_settings()

    def _save_settings(self) -> None:
        _write_json(self.settings_path, self._settings)

    def _get_setting(self, key: str, default: Any = None) -> Any:
        value = self._settings.get(key)
        return default if value is None else value

    def _set_setting(self, key: str, value: Any) -> None:
        self._settings[key] = value
        self._save_settings()

    # ------------------------------------------------------------------
    # Lists
    # ------------------------------------------------------------------

    def _lists_dir(self) -> Path:
        if self._settings.get("lists_erased"):
            return self.download_dir
        if (self.download_dir / "index.json").is_file():
            return self.download_dir
        return self.bundled_dir

    def _index(self) -> Dict[str, Any]:
        raw = _read_json(self._lists_dir() / "index.json", {})
        return raw if isinstance(raw, dict) else {"lists": []}

    @staticmethod
    def _entry_appid(entry: Dict[str, Any]) -> int:
        if entry.get("appid") is not None:
            try:
                return int(entry["appid"])
            except (TypeError, ValueError):
                return 0
        appids = entry.get("appids") or []
        try:
            return int(appids[0]) if appids else 0
        except (TypeError, ValueError):
            return 0

    def _entries_for_appid(self, appid: int) -> List[Dict[str, Any]]:
        entries = self._index().get("lists") or []
        return [
            entry
            for entry in entries
            if isinstance(entry, dict) and self._entry_appid(entry) == int(appid)
        ]

    def _load_list(self, entry: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        rel = str(entry.get("file") or "")
        if not rel or ".." in rel or rel.startswith("/") or "\\" in rel:
            return None
        try:
            with open(self._lists_dir() / rel, "r", encoding="utf-8") as handle:
                data = json.load(handle)
            return data if isinstance(data, dict) else None
        except (OSError, ValueError):
            return None

    def _has_save(self, appid: int, game: Dict[str, Any]) -> bool:
        pattern = (game.get("save") or {}).get("glob")
        return bool(pattern and kh._find_save(appid, pattern))

    def _list_file_available(self, file: str) -> bool:
        if not file or ".." in file or file.startswith("/") or "\\" in file:
            return False
        path = self._lists_dir() / file
        if not path.is_file():
            return False
        game = self._load_list({"file": file})
        return bool(game and game.get("sections"))

    def _game_info(self, entry: Dict[str, Any]) -> Dict[str, Any]:
        file = str(entry.get("file") or "")
        return {
            "id": entry.get("id", ""),
            "title": entry.get("title", entry.get("id", "")),
            "appid": self._entry_appid(entry),
            "collection": entry.get("collection", ""),
            "file": file,
            "available": self._list_file_available(file) if file else False,
        }

    def _list_games_info(self) -> List[Dict[str, Any]]:
        index = self._index()
        return [
            self._game_info(entry)
            for entry in (index.get("lists") or [])
            if isinstance(entry, dict)
        ]

    def _installed_appids(self) -> set:
        found = set()
        try:
            libraries = kh._steam_libraries()
        except Exception:
            libraries = []
        for library in libraries or []:
            folder = os.path.join(str(library), "steamapps")
            try:
                names = os.listdir(folder)
            except OSError:
                continue
            for name in names:
                match = re.match(r"appmanifest_(\d+)\.acf$", name)
                if match:
                    found.add(int(match.group(1)))
        return found

    # ------------------------------------------------------------------
    # Progress
    # ------------------------------------------------------------------

    def get_checklist(self, appid: Any = 0, list_id: Any = "") -> Dict[str, Any]:
        try:
            appid_int = int(appid or 0)
        except (TypeError, ValueError):
            appid_int = 0
        entries = self._entries_for_appid(appid_int)
        if not entries:
            return {"available": False}
        wanted = str(list_id or "").strip()
        chosen = next((e for e in entries if str(e.get("id")) == wanted), None) if wanted else None
        if chosen is not None:
            self._set_setting("list_%s" % appid_int, str(chosen.get("id")))
        if chosen is None:
            saved = self._get_setting("list_%s" % appid_int, None)
            chosen = next((e for e in entries if str(e.get("id")) == saved), None)
        if chosen is None:
            # One app can hold several titles. Use the first list with a save file.
            for entry in entries:
                game = self._load_list(entry)
                if game and self._has_save(appid_int, game):
                    chosen = entry
                    break
        chosen = chosen or entries[0]
        titles = [{"id": e["id"], "title": e.get("title", e["id"])} for e in entries]
        game = self._load_list(chosen)
        if not game:
            return {
                "available": True,
                "listId": chosen.get("id"),
                "title": chosen.get("title", ""),
                "collection": chosen.get("collection", ""),
                "titles": titles,
                "sections": [],
                "error": "list file missing",
            }
        return self._checklist_result(appid_int, chosen, titles, game)

    def _checklist_result(
        self,
        appid: int,
        chosen: Dict[str, Any],
        titles: List[Dict[str, Any]],
        game: Dict[str, Any],
    ) -> Dict[str, Any]:
        kh._FAILED.clear()
        result: Dict[str, Any] = {
            "available": True,
            "listId": chosen.get("id"),
            "titles": titles,
            "title": game.get("title", chosen.get("title", "")),
            "collection": game.get("collection") or chosen.get("collection", ""),
            "sections": [],
            "error": None,
            "savePath": None,
            "slot": 1,
            "slots": 0,
            "playtime": None,
        }
        save = game.get("save") or {}
        save_glob = save.get("glob")
        kind = save.get("kind", "")
        path = kh._find_save(appid, save_glob) if save_glob else None
        result["savePath"] = path

        if kind == "kh1fm-png":
            if not save_glob:
                result["error"] = "list has no save pattern"
                return result
            if not path:
                result["error"] = "save file not found"
                return result
            try:
                raw = kh._read_png_chunk(path)
            except OSError as error:
                result["error"] = "cannot read save: %s" % error
                return result
            if not raw:
                result["error"] = "save has no data chunk"
                return result
            slots = kh._kh1_slots(raw)
            if not slots:
                result["error"] = "no save slot found"
                return result
            result["slots"] = len(slots)
            slot_key = "slot_%s" % chosen.get("id")
            slot = int(self._get_setting(slot_key, 1) or 1)
            slot = max(1, min(slot, len(slots)))
            result["slot"] = slot
            start, blob = slots[slot - 1]
            fields = kh._kh1_fields(blob)
            fields["achievements"] = kh._steam_achievements(appid, path)
            result["playtime"] = kh._kh1_playtime(raw, start)
            result["level"] = fields["level"]
            result["munny"] = fields["munny"]
        elif kind == "khrecom-png":
            if not save_glob:
                result["error"] = "list has no save pattern"
                return result
            if not path:
                result["error"] = "save file not found"
                return result
            try:
                raw = kh._read_png_chunk(path)
            except OSError as error:
                result["error"] = "cannot read save: %s" % error
                return result
            if not raw:
                result["error"] = "save has no data chunk"
                return result
            slots = kh._khrecom_slots(raw)
            if not slots:
                result["error"] = "no save slot found"
                return result
            result["slots"] = len(slots)
            slot_key = "slot_%s" % chosen.get("id")
            slot = int(self._get_setting(slot_key, 1) or 1)
            slot = max(1, min(slot, len(slots)))
            result["slot"] = slot
            fields = kh._khrecom_fields(slots[slot - 1][1])
            fields["achievements"] = kh._steam_achievements(appid, path)
            result["level"] = fields["level"] if fields["level"] > 0 else None
            result["munny"] = fields["munny"]
            other = "Riku" if fields["mode"] == "sora" else "Sora"
            result["warning"] = (
                "This slot is %s's story. %s's rows show a dash; "
                "pick a %s slot to read them." % (fields["mode"].capitalize(), other, other)
            )
        elif kind == "kh2fm-png":
            if not save_glob:
                result["error"] = "list has no save pattern"
                return result
            if not path:
                result["error"] = "save file not found"
                return result
            try:
                raw = kh._read_png_chunk(path)
            except OSError as error:
                result["error"] = "cannot read save: %s" % error
                return result
            if not raw:
                result["error"] = "save has no data chunk"
                return result
            slots = kh._kh2fm_slots(raw)
            if not slots:
                result["error"] = "no save slot found"
                return result
            result["slots"] = len(slots)
            slot_key = "slot_%s" % chosen.get("id")
            slot = int(self._get_setting(slot_key, 1) or 1)
            slot = max(1, min(slot, len(slots)))
            result["slot"] = slot
            blob = slots[slot - 1][1]
            fields = kh._kh2fm_fields(blob)
            fields["achievements"] = kh._steam_achievements(appid, path)
            result["playtime"] = kh._kh2fm_playtime(blob)
            result["level"] = fields["level"] if fields["level"] > 0 else None
            result["munny"] = fields["munny"]
        elif kind == "khbbsfm-png":
            if not save_glob:
                result["error"] = "list has no save pattern"
                return result
            if not path:
                result["error"] = "save file not found"
                return result
            try:
                raw = kh._read_png_chunk(path)
            except OSError as error:
                result["error"] = "cannot read save: %s" % error
                return result
            if not raw:
                result["error"] = "save has no data chunk"
                return result
            slots = kh._khbbsfm_slots(raw)
            if not slots:
                result["error"] = "no save slot found"
                return result
            result["slots"] = len(slots)
            slot_key = "slot_%s" % chosen.get("id")
            slot = int(self._get_setting(slot_key, 1) or 1)
            slot = max(1, min(slot, len(slots)))
            result["slot"] = slot
            blob = slots[slot - 1][1]
            fields = kh._khbbsfm_fields(blob)
            fields["achievements"] = kh._steam_achievements(appid, path)
            result["playtime"] = fields["playtime"]
            result["level"] = fields["level"] if fields["level"] > 0 else None
            result["munny"] = fields["munny"]
        else:
            # The save of this game is not read yet. Trophies come from Steam.
            fields = {"achievements": kh._steam_achievements(appid, path)}
            result["slots"] = 0
            result["slot"] = 0
            result["warning"] = (
                "This game's save is not read yet. The trophies come "
                "from Steam; tick the other rows with the \u270e icon."
            )

        list_id = str(chosen.get("id") or "")
        ticked = {str(value) for value in (self._get_setting("manual_%s" % list_id, []) or [])}
        for section in game.get("sections", []):
            items = []
            for item in section.get("items", []):
                check = item.get("check", {})
                # Achievements need a Steam equivalent; PlayStation-only rows stay out.
                if section.get("id") == "achievements" and (
                    item.get("manual") or check.get("type") == "manual"
                ):
                    continue
                manual = bool(item.get("manual"))
                item_mode = item.get("mode")
                save_mode = fields.get("mode")
                na = bool(item_mode and save_mode and item_mode != save_mode)
                value = 0 if na else kh._eval_check(check, fields)
                target = item.get("target", 1)
                row = {
                    "id": item["id"],
                    "name": item["name"],
                    "note": item.get("note", ""),
                    "value": value,
                    "target": target,
                    "done": value >= target,
                }
                if na:
                    row["na"] = True
                elif manual:
                    row["manual"] = True
                    row["done"] = item["id"] in ticked
                    row["value"] = 1 if row["done"] else 0
                items.append(row)
            applicable = [row for row in items if not row.get("na")]
            result["sections"].append(
                {
                    "id": section["id"],
                    "title": section["title"],
                    "items": items,
                    "done": sum(1 for item in applicable if item["done"]),
                    "total": len(applicable),
                    "manual": sum(1 for item in applicable if item.get("manual") and not item["done"]),
                }
            )
        if kh._FAILED:
            result["warning"] = (
                "%d checks do not fit this plugin build. "
                "Install the newest plugin and list together." % len(kh._FAILED)
            )
        return result

    def toggle_check(self, list_id: Any = "", item_id: Any = "") -> Dict[str, Any]:
        lid = str(list_id or "").strip()
        iid = str(item_id or "").strip()
        if not lid or not iid:
            raise ValueError("Missing list or item")
        key = "manual_%s" % lid
        ticked = [str(value) for value in (self._get_setting(key, []) or [])]
        if iid in ticked:
            ticked.remove(iid)
            checked = False
        else:
            ticked.append(iid)
            checked = True
        self._set_setting(key, ticked)
        return {"ok": True, "checked": checked, "list_id": lid, "item_id": iid, "items": ticked}

    def set_slot(self, appid: Any = 0, list_id: Any = "", slot: Any = 1) -> Dict[str, Any]:
        try:
            appid_int = int(appid or 0)
            slot_int = max(1, int(slot or 1))
        except (TypeError, ValueError):
            raise ValueError("Invalid app or slot")
        entries = self._entries_for_appid(appid_int)
        chosen = None
        if list_id:
            chosen = next((e for e in entries if str(e.get("id")) == str(list_id)), None)
        if chosen is None:
            saved = self._get_setting("list_%s" % appid_int, None)
            chosen = next((e for e in entries if str(e.get("id")) == saved), None)
        if chosen is None:
            chosen = entries[0] if entries else None
        lid = str(chosen.get("id")) if chosen else str(list_id or appid_int)
        self._set_setting("slot_%s" % lid, slot_int)
        return self.get_checklist(appid_int, lid)

    def set_list(self, appid: Any = 0, list_id: Any = "") -> bool:
        try:
            appid_int = int(appid or 0)
        except (TypeError, ValueError):
            appid_int = 0
        self._set_setting("list_%s" % appid_int, str(list_id or ""))
        return True

    def has_list(self, appid: Any = 0) -> bool:
        try:
            appid_int = int(appid or 0)
        except (TypeError, ValueError):
            return False
        return bool(self._entries_for_appid(appid_int))

    def list_appids(self) -> List[int]:
        index = self._index()
        found = set()
        for entry in index.get("lists") or []:
            if isinstance(entry, dict):
                appid = self._entry_appid(entry)
                if appid > 0:
                    found.add(appid)
        return sorted(found)

    def list_status(self, appid: Any = 0) -> Dict[str, Any]:
        index = self._index()
        entries = [entry for entry in (index.get("lists") or []) if isinstance(entry, dict)]
        try:
            wanted = int(appid or 0)
        except (TypeError, ValueError):
            wanted = 0
        ready = 0
        running = []
        for entry in entries:
            file = str(entry.get("file") or "")
            if file and (self._lists_dir() / file).is_file():
                ready += 1
            if wanted and self._entry_appid(entry) == wanted:
                running.append(self._game_info(entry))
        return {"total": len(entries), "ready": ready, "running": running}

    def search_games(self, query: Any = "", limit: Any = 20) -> Dict[str, Any]:
        text = " ".join(str(query or "").lower().split())
        if not text:
            return {"games": [], "total": 0}
        try:
            cap = max(1, min(int(limit or 20), 50))
        except (TypeError, ValueError):
            cap = 20
        tokens = text.split()
        hits = []
        index = self._index()
        for entry in index.get("lists") or []:
            if not isinstance(entry, dict):
                continue
            title = str(entry.get("title", entry.get("id", "")))
            title_l = title.lower()
            collection_l = str(entry.get("collection", "")).lower()
            game_id = str(entry.get("id", ""))
            haystack = " ".join((title_l, collection_l, game_id.lower(), str(self._entry_appid(entry))))
            if not all(token in haystack for token in tokens):
                continue
            if title_l.startswith(text):
                rank = 0
            elif all(token in title_l for token in tokens):
                rank = 1
            elif all(token in collection_l for token in tokens):
                rank = 2
            else:
                rank = 3
            hits.append((rank, title_l, game_id, entry))
        hits.sort(key=lambda item: (item[0], item[1], item[2]))
        return {"games": [self._game_info(item[3]) for item in hits[:cap]], "total": len(hits)}

    def library_games(self, appids: Any = None) -> List[Dict[str, Any]]:
        owned = set()
        for value in appids or []:
            try:
                owned.add(int(value))
            except (TypeError, ValueError):
                pass
        if not owned:
            owned = self._installed_appids()
        index = self._index()
        matched = [
            entry
            for entry in (index.get("lists") or [])
            if isinstance(entry, dict) and self._entry_appid(entry) in owned
        ]
        matched.sort(
            key=lambda entry: (
                str(entry.get("title", entry.get("id", ""))).lower(),
                str(entry.get("id", "")),
            )
        )
        return [self._game_info(entry) for entry in matched]

    # ------------------------------------------------------------------
    # Update and erase lists
    # ------------------------------------------------------------------

    def sync_lists(self) -> Dict[str, Any]:
        """Fetch the lists from the repository. Says why when there is nothing."""
        base = LISTS_BASE_URL.rstrip("/")
        index = None
        folder = ""
        problem = None
        for folder in ("", "lists/"):
            try:
                index = _http_json(base + "/" + folder + "index.json")
                break
            except urllib.error.HTTPError as error:
                problem = "404" if error.code == 404 else "HTTP %s" % error.code
            except Exception as error:  # noqa: BLE001
                problem = str(error)
        if index is None and problem == "404":
            return {
                "ok": False,
                "count": 0,
                "error": "Nothing to download yet. The plugin keeps the list that came with it.",
            }
        if index is None or not isinstance(index, dict):
            return {"ok": False, "count": 0, "error": "Cannot reach the list server (%s)." % problem}
        entries = [entry for entry in index.get("lists", []) if isinstance(entry, dict) and entry.get("file")]
        if not entries:
            return {"ok": False, "count": 0, "error": "Nothing to download yet. The online index lists no games."}

        # Stage the new files first. If no list downloads, the old files stay as they were.
        self.download_dir.parent.mkdir(parents=True, exist_ok=True)
        staging = tempfile.mkdtemp(prefix=".lists-", dir=str(self.download_dir.parent))
        try:
            with open(os.path.join(staging, "index.json"), "w", encoding="utf-8") as handle:
                json.dump(index, handle)
            count = 0
            for entry in entries:
                rel = str(entry.get("file") or "")
                try:
                    data = _http_json(base + "/" + folder + rel)
                except Exception:  # noqa: BLE001
                    continue
                if not isinstance(data, dict) or not data.get("sections"):
                    continue
                path = os.path.normpath(os.path.join(staging, rel))
                if not path.startswith(os.path.normpath(staging) + os.sep):
                    continue
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "w", encoding="utf-8") as handle:
                    json.dump(data, handle)
                count += 1
            if not count:
                return {
                    "ok": False,
                    "count": 0,
                    "error": "The online index points at lists that are not there.",
                }
            backup = str(self.download_dir) + ".old"
            if os.path.isdir(backup):
                shutil.rmtree(backup, ignore_errors=True)
            had_old = self.download_dir.exists()
            if had_old:
                os.replace(self.download_dir, backup)
            try:
                os.replace(staging, self.download_dir)
                staging = None
            except OSError:
                if had_old and os.path.isdir(backup):
                    os.replace(backup, self.download_dir)
                raise
            if had_old:
                shutil.rmtree(backup, ignore_errors=True)
        except (OSError, ValueError) as error:
            return {"ok": False, "count": 0, "error": "Cannot save the downloaded lists: %s" % error}
        finally:
            if staging and os.path.isdir(staging):
                shutil.rmtree(staging, ignore_errors=True)

        self._settings["lists_erased"] = False
        self._settings["lists_commit_base"] = base
        try:
            commit = _github_commit(base)
        except Exception:  # noqa: BLE001 - update check can run later
            commit = None
        self._settings["lists_commit"] = commit.get("sha") if commit and commit.get("sha") else None
        self._save_settings()
        self._update_cache = {"base": None, "at": 0.0, "result": None}
        return {"ok": True, "count": count}

    # Kept for the earlier Deck Companion callable name.
    def update_lists(self) -> Dict[str, Any]:
        return self.sync_lists()

    def check_updates(self, force: Any = False) -> Dict[str, Any]:
        """Check if the list repository has changes since the last download."""
        base = LISTS_BASE_URL.rstrip("/")
        now = time.time()
        cached = self._update_cache
        if (
            not force
            and cached["result"] is not None
            and cached["base"] == base
            and now - cached["at"] < UPDATE_CHECK_SECONDS
        ):
            return cached["result"]
        result = self._check_updates_result(base)
        if not result.get("error"):
            self._update_cache.update(base=base, at=now, result=result)
        return result

    def _check_updates_result(self, base: str) -> Dict[str, Any]:
        index_path = self._lists_dir() / "index.json"
        has_index = index_path.is_file() and not self._settings.get("lists_erased")
        try:
            commit = _github_commit(base)
            github_error = None
        except Exception as error:  # noqa: BLE001 - use the index fallback
            commit = None
            github_error = str(error)
        if commit and commit.get("sha"):
            remote = commit["sha"]
            if not has_index:
                return {"available": True, "reason": "local_missing", "remote": remote}
            local = self._settings.get("lists_commit")
            local_base = self._settings.get("lists_commit_base")
            if local and local_base == base:
                return {"available": local != remote, "local": local, "remote": remote}
            try:
                remote_index = _remote_index_doc(base)
            except Exception:  # noqa: BLE001
                return {"available": True, "reason": "no_local_commit", "remote": remote}
            return {"available": self._index() != remote_index, "remote": remote}
        try:
            remote_index = _remote_index_doc(base)
        except Exception as error:  # noqa: BLE001 - offline is not an update
            return {"available": False, "error": github_error or str(error)}
        if not has_index:
            return {"available": True, "reason": "local_missing"}
        return {"available": self._index() != remote_index}

    def reset_lists(self) -> Dict[str, Any]:
        """Hide every list file. The checklists stay gone until the next update."""
        removed = 0
        if self.download_dir.exists():
            for _root, _dirs, files in os.walk(self.download_dir):
                removed += sum(1 for name in files if name != ".bundled")
            try:
                shutil.rmtree(self.download_dir)
            except OSError as error:
                return {
                    "ok": False,
                    "removed": 0,
                    "games": 0,
                    "error": "Cannot erase the list files: %s" % error,
                }
        self._settings["lists_erased"] = True
        self._settings["lists_commit"] = None
        self._settings["lists_commit_base"] = None
        self._save_settings()
        self._update_cache = {"base": None, "at": 0.0, "result": None}
        return {"ok": True, "removed": removed, "games": 0}
