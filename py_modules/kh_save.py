"""Kingdom Hearts save-file readers and checklist check evaluation.

Ported from the old Checklist plugin (kh-checklist) backend.
Standard library only. Reads save files; does not write game data.
"""

from __future__ import annotations

import glob
import os
import re
import struct
from typing import Any

_LOG_WARNING = None
_WARNED = set()
_FAILED = []


def set_log_warning(callback):
    global _LOG_WARNING
    _LOG_WARNING = callback


def _steam_libraries():
    roots = [
        os.path.expanduser("~/.local/share/Steam"),
        os.path.expanduser("~/.steam/steam"),
    ]
    found = []
    for root in roots:
        vdf = os.path.join(root, "steamapps", "libraryfolders.vdf")
        if os.path.exists(vdf):
            try:
                text = open(vdf, encoding="utf-8", errors="ignore").read()
                found.extend(re.findall(r'"path"\s+"([^"]+)"', text))
            except OSError:
                pass
        found.append(root)
    unique = []
    for path in found:
        if path not in unique:
            unique.append(path)
    return unique


def _find_save(appid, rel_glob):
    """Return the newest file that matches the list's save pattern."""
    for library in _steam_libraries():
        base = os.path.join(
            library, "steamapps", "compatdata", str(appid),
            "pfx", "drive_c", "users", "steamuser",
        )
        hits = glob.glob(os.path.join(base, rel_glob))
        if hits:
            hits.sort(key=os.path.getmtime, reverse=True)
            return hits[0]
    return None


def _read_png_chunk(path, want=b"sqEX"):
    """Return the data of one PNG chunk, without the rest of the file."""
    with open(path, "rb") as handle:
        if handle.read(8) != b"\x89PNG\r\n\x1a\n":
            return None
        while True:
            head = handle.read(8)
            if len(head) < 8:
                return None
            length = struct.unpack(">I", head[:4])[0]
            ctype = head[4:8]
            if ctype == want:
                return handle.read(length)
            handle.seek(length + 4, os.SEEK_CUR)



# ---------------------------------------------------------------- KH1 FM


KH1_BLOB = 0x16C00
KH1_GUMI = 0x2400


def _kh1_slots(raw):
    """Find every save slot in the container. A slot holds 'GUMI' at +0x2400."""
    slots = []
    pos = raw.find(b"GUMI")
    while pos != -1:
        start = pos - KH1_GUMI
        blob = raw[start:start + KH1_BLOB]
        if len(blob) == KH1_BLOB and struct.unpack_from("<I", blob, 0)[0] in (4, 5):
            slots.append((start, blob))
        pos = raw.find(b"GUMI", pos + 1)
    return slots


def _kh1_fields(blob):
    u8 = lambda off: blob[off]
    u16 = lambda off: struct.unpack_from("<H", blob, off)[0]
    u32 = lambda off: struct.unpack_from("<I", blob, off)[0]
    return {
        "level": u8(0x04),
        "munny": u32(0x1641C),
        "difficulty": u32(0x1642C),
        "journal_complete": u8(0x16474),
        "treasures": blob[0x5CC:0x5CC + 0x1FD],
        "dalmatians": blob[0x1703:0x1703 + 13],
        "reports": blob[0x19C0:0x19C2],
        "synth": blob[0x19C8:0x19CD],
        "journal_chars": blob[0x16E3:0x16E3 + 23],
        "trinity_count": list(blob[0x1C66:0x1C66 + 6]),
        "trinity_flags": blob[0x1C6C:0x1C6C + 0x48],
        "minigames": list(struct.unpack_from("<70i", blob, 0x1728)),
        "heartless": list(struct.unpack_from("<51H", blob, 0x07D8)),
        "heartless_killed": u16(0x0856),  # Final Mix offset, see ref/kh1.py
        "magiclevels": list(blob[0x0492:0x0499]),
        "cup_phil": u8(0x0F36),
        "cup_pegasus": u8(0x0F37),
        "cup_hercules": u8(0x0F38),
        "cup_hades": u8(0x0F39),
        "gold_match": u8(0x0F69),
        "platinum_match": u8(0x0F6A),
        "trinity_extra": blob[0x1E10:0x1E11],
        "world_progress": list(blob[0x1500:0x1500 + 20]),
        "clams": blob[0x1DA9:0x1DAB],
        "summons": list(blob[0x07D0:0x07D7]),
        "safe_postcard": blob[0x1CB7:0x1CB8],
        "gizmo_postcards": blob[0x1CBE:0x1CBF],
        "misc_postcards": blob[0x1CC0:0x1CC1],
        "inventory": blob[0x499:0x499 + 0x100],
        "gummi_blocks": blob[0xBE78:0xBE78 + 160],
    }


# ---------------------------------------------------------------- steam trophies

_STEAM_CACHE = {}


def _steam_root(save_path):
    """Find the Steam folder: the save sits under steamapps/compatdata/<appid>."""
    path = os.path.abspath(save_path or "")
    while path and os.path.dirname(path) != path:
        if os.path.basename(path) == "steamapps":
            return os.path.dirname(path)
        path = os.path.dirname(path)
    for guess in ("~/.local/share/Steam", "~/.steam/steam"):
        candidate = os.path.expanduser(guess)
        if os.path.isdir(candidate):
            return candidate
    return None


def _kv_read(data, pos=0):
    """Valve binary keyvalues: type byte, then key, then value."""
    items = {}
    while pos < len(data):
        kind = data[pos]
        if kind == 8:
            return items, pos + 1
        pos += 1
        end = data.index(b"\x00", pos)
        key = data[pos:end].decode("utf-8", "replace")
        pos = end + 1
        if kind == 0:
            items[key], pos = _kv_read(data, pos)
        elif kind == 1:
            end = data.index(b"\x00", pos)
            items[key] = data[pos:end].decode("utf-8", "replace")
            pos = end + 1
        elif kind in (2, 3, 4, 6):
            items[key] = struct.unpack("<I", data[pos:pos + 4])[0]
            pos += 4
        elif kind == 7:
            items[key] = struct.unpack("<Q", data[pos:pos + 8])[0]
            pos += 8
        else:
            raise ValueError("keyvalues type %r" % kind)
    return items, pos


def _steam_achievements(appid, save_path):
    """The trophies Steam has unlocked for this game, as {'<group>_<id>'}.

    Steam keeps them in appcache/stats/UserGameStats_<account>_<appid>.bin.
    Returns an empty set when the file is not there.
    """
    root = _steam_root(save_path)
    if not root:
        return set()
    folder = os.path.join(root, "appcache", "stats")
    try:
        names = [name for name in os.listdir(folder)
                 if name.startswith("UserGameStats_")
                 and name.endswith("_%d.bin" % int(appid))]
    except OSError:
        return set()
    if not names:
        return set()
    path = max((os.path.join(folder, name) for name in names), key=os.path.getmtime)
    try:
        stamp = os.path.getmtime(path)
        cached = _STEAM_CACHE.get(path)
        if cached and cached[0] == stamp:
            return cached[1]
        with open(path, "rb") as handle:
            tree, _ = _kv_read(handle.read())
        found = set()
        for group, node in (tree.get("cache") or {}).items():
            if not isinstance(node, dict) or not str(group).isdigit():
                continue
            for number in (node.get("AchievementTimes") or {}):
                found.add("%s_%s" % (group, number))
        _STEAM_CACHE[path] = (stamp, found)
        return found
    except (OSError, ValueError, IndexError, struct.error) as error:
        _warn_once("steam trophies unreadable: %r" % error)
        return set()


def _kh1_playtime(raw, slot_start):
    """system.bin sits 0x16C40 after the slot blob and starts with 'KHSQ'."""
    base = slot_start + 0x16C40
    if raw[base:base + 4] != b"KHSQ":
        return None
    frames = struct.unpack_from("<I", raw, base + 0x10)[0]
    return frames // 60


# ---------------------------------------------------------------- Re:CoM

# PC save archive inside the sqEX PNG chunk: 100 entries of 0x158 bytes at
# 0x10, then one block of at most 0x3A30 bytes per entry.
KHRE_TABLE = 0x10
KHRE_ENTRY_COUNT = 100
KHRE_ENTRY_LEN = 0x158
KHRE_ENCRYPTED = 0xF0  # first part of the entry table, XORed with the key at 0xF0
KHRE_DATA = 0x8670
KHRE_STRIDE = 0x3A30
KHRE_SLOT_SIZE = 0x3630


def _sqex_entries(raw, stride):
    """Names and data ranges of the entries in a Kingdom Hearts PC archive."""
    size = KHRE_ENTRY_COUNT * KHRE_ENTRY_LEN
    if len(raw) < KHRE_TABLE + size:
        return []
    table = bytearray(raw[KHRE_TABLE:KHRE_TABLE + size])
    key = raw[KHRE_ENCRYPTED:KHRE_ENCRYPTED + 0x10]
    for pos in range(KHRE_ENCRYPTED):
        table[pos] ^= key[pos & 15]
    out = []
    for index in range(KHRE_ENTRY_COUNT):
        base = index * KHRE_ENTRY_LEN
        name = bytes(table[base:base + 0x40]).split(b"\x00", 1)[0].decode("ascii", "ignore")
        length = struct.unpack_from("<i", table, base + 0x50)[0]
        if not name or length <= 0:
            continue
        start = KHRE_DATA + index * stride
        out.append((name, start, length))
    return out


def _khrecom_entries(raw):
    """Names and data ranges of the entries in a Re:CoM save archive."""
    return _sqex_entries(raw, KHRE_STRIDE)


def _khrecom_slots(raw):
    """The three playable save slots, in slot order. -98/-99 are backups."""
    slots = []
    for name, start, length in _khrecom_entries(raw):
        found = re.search(r"-0([1-3])$", name)
        if not found or length < KHRE_SLOT_SIZE:
            continue
        blob = raw[start:start + KHRE_SLOT_SIZE]
        if len(blob) != KHRE_SLOT_SIZE:
            continue
        if struct.unpack_from("<i", blob, 0)[0] != 7:
            continue
        slots.append((int(found.group(1)), blob))
    slots.sort(key=lambda item: item[0])
    return slots


def _khrecom_sleights(blob):
    """Sora's 83 sleight flags in the game's internal order (2 bits each at 0x2D61).

    A value of 1 or 2 means learned and 0 means not learned; both non-zero
    values count as learned.
    """
    bits = int.from_bytes(blob[0x2D61:0x2D61 + 21], "little")
    return bytes(1 if (bits >> (index * 2)) & 3 else 0 for index in range(83))


def _khrecom_fields(blob):
    """Fields of one Re:CoM slot. One slot is one story: Sora or Riku."""
    u32 = lambda off: struct.unpack_from("<i", blob, off)[0]
    return {
        "mode": "riku" if blob[0x480] == 1 else "sora",
        "difficulty": blob[0x481],
        "story_sora": struct.unpack_from("<H", blob, 0x324)[0],
        "story_riku": struct.unpack_from("<H", blob, 0x326)[0],
        "level": u32(0x2D54),
        "munny": u32(0x2D58),
        "chars_sora": blob[0x2DDB:0x2E43],
        "chars_riku": blob[0x2E43:0x2E7B],
        "cards_sora": blob[0x2E7B:0x2F13],
        "cards_riku": blob[0x2F13:0x2F4E],
        "minigames": blob[0x2F4E:0x2F54],
        "sleights_sora": _khrecom_sleights(blob),
    }


# ---------------------------------------------------------------- KH2 FM

# Same PC save archive layout as Re:CoM, with bigger slot blocks.
KH2_STRIDE = 0x10FC0
KH2_SLOT_SIZE = 0x10FC0

# 210 Gummi block counts, then 29 Gummi blueprint flags. The 27 non-default
# sample models use positions 0..18,20..25,27,28; 19 and 26 stay zero.
KH2_GUMMI_BLUEPRINTS = 0x10E60 + 210

# Mushroom XIII mini-game records 28..39 (No. 1..12). Each rule is
# ("score", minimum) or ("time", maximum frames). No. 13 needs all 12.
KH2_MUSHROOM_RULES = (
    ("score", 70), ("score", 80), ("score", 450), ("score", 85),
    ("time", 600), ("time", 2700), ("time", 600), ("score", 85),
    ("score", 75), ("time", 3300), ("time", 1140), ("score", 40),
)

# Mission targets for records 0..27. Junk Sweep's hit target cannot be read
# from its swing record, so it has no automatic goal here.
KH2_MINIGAME_GOALS = (
    ("score", 2000), ("score", 1000), ("score", 5000), ("score", 3000),
    ("score", 2500), ("score", 1300), ("score", 10000), ("score", 15000),
    ("score", 1000), ("score", 150), ("score", 30), ("time", 1800),
    ("time", 900), ("time", 600), ("time", 840), ("score", 100),
    None, ("score", 18000), ("score", 8000), ("score", 2000),
    ("score", 10), ("time", 2400), ("score", 200), ("score", 1000),
    ("score", 1000), ("score", 8000), ("time", 5400), ("score", 65),
)


def _kh2fm_slots(raw):
    """The five playable save slots, in slot order. -SYS is system data."""
    slots = []
    for name, start, length in _sqex_entries(raw, KH2_STRIDE):
        found = re.search(r"-0([0-4])$", name)
        if not found or length < KH2_SLOT_SIZE:
            continue
        blob = raw[start:start + KH2_SLOT_SIZE]
        if len(blob) != KH2_SLOT_SIZE or blob[:4] != b"KH2J":
            continue
        if struct.unpack_from("<I", blob, 4)[0] != 0x3A:
            continue
        slots.append((int(found.group(1)), blob))
    slots.sort(key=lambda item: item[0])
    return slots


def _kh2fm_fields(blob):
    """Fields of one Kingdom Hearts II Final Mix slot."""
    u32 = lambda off: struct.unpack_from("<I", blob, off)[0]
    records = [struct.unpack_from("<II", blob, 0x3DB4 + index * 8)
               for index in range(40)]
    scores = [score for _kind, score in records]
    minigame_done = [1 if kind or score else 0 for kind, score in records]
    mushroom_done = []
    for index, (mode, limit) in enumerate(KH2_MUSHROOM_RULES):
        score = scores[28 + index]
        if mode == "score":
            mushroom_done.append(1 if score >= limit else 0)
        else:
            mushroom_done.append(1 if 0 < score <= limit else 0)
    minigame_goals = []
    for index, rule in enumerate(KH2_MINIGAME_GOALS):
        if rule is None:
            minigame_goals.append(0)
            continue
        mode, limit = rule
        score = scores[index]
        if mode == "score":
            minigame_goals.append(1 if score >= limit else 0)
        else:
            minigame_goals.append(1 if 0 < score <= limit else 0)
    minigame_goals.extend(mushroom_done)
    synthesis_log = list(struct.unpack_from("<60I", blob, 0x4B34))
    gummi_missions = [1 if blob[0x100E0 + index * 0x40 + 0x1C] else 0
                      for index in range(27)]
    gummi_s_rank = [1 if (blob[0x100E0 + index * 0x40 + 0x1B] == 6
                          and blob[0x100E0 + index * 0x40 + 0x1C]) else 0
                    for index in range(27)]
    return {
        "level": blob[0x24F0 + 0x0F],
        "munny": u32(0x2440),
        "progress": blob[0x1C90:0x1C90 + 19 * 0x20],
        "treasures": blob[0x23AC:0x23E0],
        "puzzles": blob[0x24A0:0x24D0],
        "reports": blob[0x36C4:0x36C7],
        "heartless": list(struct.unpack_from("<72I", blob, 0x3748)),
        "nobodies": list(struct.unpack_from("<12I", blob, 0x38C8)),
        "limit_usage": list(struct.unpack_from("<21H", blob, 0x3D48)),
        "minigame_scores": scores,
        "minigame_done": minigame_done,
        "minigame_goals": minigame_goals,
        "mushroom_done": mushroom_done,
        "bonus_flags": blob[0x3704:0x370E],
        "struggle": list(blob[0x3FC4:0x3FCD]),
        "inventory": blob[0x3580:0x36C0],
        "synthesis_creations": blob[0x4A10:0x4A18],
        "synthesis_log": synthesis_log,
        "synthesis_total": sum(synthesis_log),
        "gummi_missions": gummi_missions,
        "gummi_s_rank": gummi_s_rank,
        "gummi_blueprints": blob[KH2_GUMMI_BLUEPRINTS:KH2_GUMMI_BLUEPRINTS + 29],
    }


def _kh2fm_playtime(blob):
    """Total play time in seconds: 21 32-bit frame counters at 0x2444."""
    frames = sum(struct.unpack_from("<21I", blob, 0x2444))
    return frames // 60


# ---------------------------------------------------------------- BBS FM

# Same PC save archive layout as Re:CoM and KH2, with BBS block sizes.
KHBBS_STRIDE = 0x13C00
KHBBS_SLOT_SIZE = 0x11E50
KHBBS_CHARACTERS = {1: "ventus", 2: "aqua", 3: "terra"}
KHBBS_RUMBLE_LIMITS_MS = (150000, 300000, 300000, 330000)


def _khbbsfm_slots(raw):
    """The playable BBS save slots, in slot number order."""
    slots = []
    for name, start, length in _sqex_entries(raw, KHBBS_STRIDE):
        found = re.search(r"BBS-(\d+)$", name)
        if not found or length < KHBBS_SLOT_SIZE:
            continue
        blob = raw[start:start + KHBBS_SLOT_SIZE]
        if len(blob) != KHBBS_SLOT_SIZE or blob[:4] != b"BBSD":
            continue
        if struct.unpack_from("<I", blob, 4)[0] != 29:
            continue
        slots.append((int(found.group(1)), blob))
    slots.sort(key=lambda item: item[0])
    return slots


def _khbbsfm_fields(blob):
    """Fields of one Birth by Sleep Final Mix slot."""
    u16 = lambda off: struct.unpack_from("<H", blob, off)[0]
    u32 = lambda off: struct.unpack_from("<I", blob, off)[0]
    character = blob[0x17]
    mission_done = bytes(
        1 if (character in (1, 2, 3)
              and blob[0xFDB0 + index] & (1 << (character - 1))) else 0
        for index in range(9))
    ice_clear = []
    for index in range(5):
        base = 0xF8A4 + index * 0x30
        ice_clear.append(1 if blob[base + 0x0E] else 0)
        ice_clear.append(1 if blob[base + 0x1E] else 0)
    rumble = list(struct.unpack_from("<4f", blob, 0x11E10))
    finishers = set()
    for index in range(16):
        fid, state = struct.unpack_from("<HH", blob, 0x5644 + index * 8)
        if fid and state == 2:
            finishers.add(fid)
    commands = set()
    for index in range(0x200):
        cid = struct.unpack_from("<H", blob, 0x3498 + index * 10)[0]
        if cid:
            commands.add(cid)
    abilities = {
        0x1C4 + index for index in range(30)
        if blob[0x4D64 + index * 4 + 2] & 1
    }
    dlinks = set()
    dlink_enhanced = set()
    for index in range(21):
        cid = struct.unpack_from("<H", blob, 0x56C4 + index * 8)[0]
        if 0x174 <= cid <= 0x180:
            base = cid - 0x11
            dlinks.add(base)
            dlink_enhanced.add(base)
        elif 0x163 <= cid <= 0x16F:
            dlinks.add(cid)
    return {
        "mode": KHBBS_CHARACTERS.get(character),
        "character": character,
        "level": u16(0x59DC),
        "munny": u32(0x59D4),
        "playtime": u32(0x18),
        "arena": blob[0xFE8C:0xFE90],
        "mission_complete": mission_done,
        "icecream_clear": bytes(ice_clear),
        "rumble_times": rumble,
        "rumble_done": bytes(
            1 if 0 < value <= limit else 0
            for value, limit in zip(rumble, KHBBS_RUMBLE_LIMITS_MS)),
        "rumble_finished": bytes(1 if value > 0 else 0 for value in rumble),
        "finisher_ids": finishers,
        "command_ids": commands,
        "ability_ids": abilities,
        "dlink_base_ids": dlinks,
        "dlink_enhanced_ids": dlink_enhanced,
        "command_styles": list(struct.unpack_from("<15H", blob, 0xFFCC)),
        "unversed_killed": u32(0x4F18),
    }


def _bits(data):
    return sum(bin(byte).count("1") for byte in data)


def _warn_once(message):
    """Log a bad list entry once, so one broken list does not flood the log."""
    if message in _WARNED:
        return
    _WARNED.add(message)
    if _LOG_WARNING is not None:
        _LOG_WARNING("checklist: %s" % message)


def _eval_check(check, fields):
    """Never raise. A check that does not fit this save counts as zero."""
    try:
        return _eval_check_inner(check, fields)
    except (KeyError, IndexError, TypeError, ValueError) as error:
        _FAILED.append(check)
        _warn_once("check %s failed: %r" % (check, error))
        return 0


def _eval_check_inner(check, fields):
    kind = check.get("type")
    if kind == "manual":
        # Not in the save data. A person has to look at this one.
        return 0
    if kind == "achievement":
        # Steam keeps the trophies, not the save.
        return 1 if check["key"] in fields.get("achievements", ()) else 0
    if kind == "bits":
        data = fields[check["field"]]
        if "any" in check:
            for pair in check["any"]:
                if (data[int(pair[0])] >> int(pair[1])) & 1:
                    return 1
            return 0
        if "byte" in check:
            return (data[int(check["byte"])] >> int(check.get("bit", 0))) & 1
        if "range" in check:
            start, end = check["range"]
            total = 0
            for pos in range(int(start), int(end)):
                if check.get("msb"):
                    byte, bit = pos >> 3, 7 - (pos & 7)
                else:
                    byte, bit = pos >> 3, pos & 7
                total += (data[byte] >> bit) & 1
            return total
        return _bits(data)
    if kind == "flag":
        # A byte block where any non-zero value means unlocked.
        return 1 if fields[check["field"]][int(check["index"])] else 0
    if kind == "bits_all":
        for pair in check["pairs"]:
            data = fields[pair[0]]
            if not (data[int(pair[1])] >> int(pair[2])) & 1:
                return 0
        return 1
    if kind == "any_value":
        target = check.get("target", 1)
        for name in check["fields"]:
            if fields[name] >= target:
                return 1
        return 0
    if kind == "contains":
        return 1 if int(check["value"]) in fields[check["field"]] else 0
    if kind == "counter":
        return fields[check["field"]][check["index"]]
    if kind == "value":
        if "index" in check:
            return fields[check["field"]][check["index"]]
        return fields[check["field"]]
    if kind == "count_done":
        values = fields[check["field"]]
        indices = check.get("indices")
        if indices is None:
            return sum(1 for value in values if value != -1)
        return sum(1 for index in indices if values[index] != -1)
    if kind == "inventory":
        data = fields[check.get("field", "inventory")]
        if "indices" in check:
            return sum(1 for index in check["indices"] if data[int(index)] > 0)
        return data[check["index"]]
    return 0


