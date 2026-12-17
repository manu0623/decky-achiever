import os
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

from scanner import classify_shortcut, parse_binary_vdf, parse_text_vdf, scan  # noqa: E402


def _bkey(key: str) -> bytes:
    return key.encode("utf-8") + b"\x00"


def _bmap_start(key: str) -> bytes:
    return b"\x00" + _bkey(key)


def _bstr(key: str, value: str) -> bytes:
    return b"\x01" + _bkey(key) + value.encode("utf-8") + b"\x00"


def _bint(key: str, value: int) -> bytes:
    return b"\x02" + _bkey(key) + struct.pack("<i", value)


def _build_shortcuts_vdf(entries: list[dict]) -> bytes:
    out = bytearray(b"\x00shortcuts\x00")
    for index, entry in enumerate(entries):
        out += _bmap_start(str(index))
        out += _bint("appid", entry.get("appid", index + 1))
        out += _bstr("AppName", entry["name"])
        out += _bstr("Exe", entry.get("exe", ""))
        out += _bstr("StartDir", entry.get("start_dir", ""))
        if entry.get("launch_options"):
            out += _bstr("LaunchOptions", entry["launch_options"])
        if entry.get("tags"):
            out += _bmap_start("tags")
            for tag_index, tag in enumerate(entry["tags"]):
                out += _bstr(str(tag_index), tag)
            out += b"\x08"
        out += b"\x08"
    out += b"\x08"
    return bytes(out)


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


class SteamFixture:
    def __init__(self, root: Path, sd_root: Path) -> None:
        self.root = root
        self.sd_root = sd_root
        steam = root / "steamapps"
        _write(
            root / "config" / "loginusers.vdf",
            '"users"\n{\n'
            '\t"76561198116001482"\n\t{\n'
            '\t\t"AccountName"\t\t"manu0623"\n'
            '\t\t"MostRecent"\t\t"1"\n'
            "\t}\n"
            '\t"76561198116001483"\n\t{\n'
            '\t\t"AccountName"\t\t"other"\n'
            '\t\t"MostRecent"\t\t"0"\n'
            "\t}\n"
            "}\n",
        )
        userdata = root / "userdata" / "155735754" / "config"
        userdata.mkdir(parents=True, exist_ok=True)
        (root / "userdata" / "338231344").mkdir(parents=True, exist_ok=True)
        (root / "userdata" / "338231344" / "empty").write_bytes(b"x" * 13)

        _write(
            userdata / "localconfig.vdf",
            '"UserLocalConfigStore"\n{\n'
            '\t"Software"\n\t{\n'
            '\t\t"Valve"\n\t\t{\n'
            '\t\t\t"Steam"\n\t\t\t{\n'
            '\t\t\t\t"apps"\n\t\t\t\t{\n'
            '\t\t\t\t\t"220"\n\t\t\t\t\t{\n'
            '\t\t\t\t\t\t"Playtime"\t\t"250"\n'
            '\t\t\t\t\t\t"LastPlayed"\t\t"1700000000"\n'
            "\t\t\t\t\t}\n"
            '\t\t\t\t\t"340"\n\t\t\t\t\t{\n'
            '\t\t\t\t\t\t"Playtime"\t\t"0"\n'
            "\t\t\t\t\t}\n"
            "\t\t\t\t}\n"
            "\t\t\t}\n"
            "\t\t}\n"
            "\t}\n"
            "}\n",
        )

        _write(
            userdata / "shortcuts.vdf.tmp",
            "",
        )
        entries = [
            {
                "appid": 1001,
                "name": "Dusklight",
                "exe": "/home/deck/Games/Dusklight.AppImage",
                "tags": ["Tools"],
            },
            {
                "appid": 1002,
                "name": "Freegosy",
                "exe": "/home/deck/Games/freegosy.sh",
            },
            {
                "appid": 2001,
                "name": "Super Metroid",
                "exe": "/home/deck/.local/share/romm-tender/run.sh",
                "launch_options": "--rom super-metroid",
                "tags": ["romm-tender", "SNES"],
            },
            {
                "appid": 2002,
                "name": "Chrono Trigger",
                "exe": "/home/deck/.local/share/romm-tender/run.sh",
                "launch_options": "--rom chrono-trigger",
            },
        ]
        (userdata / "shortcuts.vdf").write_bytes(_build_shortcuts_vdf(entries))

        _write(
            root / "steamapps" / "libraryfolders.vdf",
            '"libraryfolders"\n{\n'
            '\t"0"\n\t{\n'
            f'\t\t"path"\t\t"{root}"\n'
            '\t\t"label"\t\t""\n'
            '\t\t"apps"\n\t\t{\n'
            '\t\t\t"220"\t\t"1500000000"\n'
            '\t\t\t"340"\t\t"500000000"\n'
            '\t\t\t"400"\t\t"900000000"\n'
            "\t\t}\n"
            "\t}\n"
            '\t"1"\n\t{\n'
            f'\t\t"path"\t\t"{sd_root}"\n'
            '\t\t"label"\t\t""\n'
            '\t\t"apps"\n\t\t{\n'
            '\t\t\t"48000"\t\t"4000000000"\n'
            '\t\t\t"50000"\t\t"1200000000"\n'
            "\t\t}\n"
            "\t}\n"
            '\t"2"\n\t{\n'
            '\t\t"path"\t\t"/run/media/deck/EMPTY"\n'
            '\t\t"label"\t\t"EMPTY"\n'
            '\t\t"apps"\n\t\t{\n'
            "\t\t}\n"
            "\t}\n"
            "}\n",
        )

        for appid, name, size in (("220", "Half-Life 2", 1500000000), ("340", "Portal", 500000000)):
            _write(
                steam / f"appmanifest_{appid}.acf",
                '"AppState"\n{\n'
                f'\t"appid"\t\t"{appid}"\n'
                f'\t"name"\t\t"{name}"\n'
                f'\t"SizeOnDisk"\t\t"{size}"\n'
                '\t"installed"\t\t"1"\n'
                "}\n",
            )


class ScannerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.root = base / "Steam"
        self.sd_root = base / "SD01T"
        self.root.mkdir(parents=True)
        SteamFixture(self.root, self.sd_root)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_vdf_parsers(self) -> None:
        parsed = parse_text_vdf('"root" { "a" "1" "sub" { "b" "2" } }')
        self.assertEqual(parsed["root"]["a"], "1")
        self.assertEqual(parsed["root"]["sub"]["b"], "2")
        raw = _build_shortcuts_vdf([{"appid": 7, "name": "Test", "exe": "/x.AppImage"}])
        b = parse_binary_vdf(raw)
        self.assertEqual(b["shortcuts"]["0"]["AppName"], "Test")
        self.assertEqual(b["shortcuts"]["0"]["appid"], 7)

    def test_summary_counts(self) -> None:
        result = scan(steam_root=self.root)
        s = result["summary"]
        self.assertEqual(s["steam_library_total"], 5)
        self.assertEqual(s["steam_installed"], 2)
        self.assertEqual(s["steam_not_installed"], 1)
        self.assertEqual(s["steam_on_unmounted_drives"], 2)
        self.assertEqual(s["libraries_total"], 3)
        self.assertEqual(s["libraries_mounted"], 1)
        self.assertEqual(s["shortcuts_total"], 4)
        self.assertEqual(s["non_steam_shortcuts"], 2)
        self.assertEqual(s["rom_shortcuts"], 2)

    def test_account_and_shortcuts_split(self) -> None:
        result = scan(steam_root=self.root)
        self.assertEqual(result["account"]["userdata_id"], "155735754")
        self.assertEqual(result["account"]["account_name"], "manu0623")
        self.assertTrue(result["account"]["shortcuts_path"].endswith("shortcuts.vdf"))
        names = {sc["name"]: sc for sc in result["shortcuts"]}
        self.assertEqual(set(names), {"Dusklight", "Freegosy"})
        self.assertEqual(names["Dusklight"]["kind"], "AppImage")
        self.assertEqual(names["Dusklight"]["tags"], ["Tools"])
        self.assertEqual(names["Freegosy"]["kind"], "Shell script")
        self.assertEqual({rom["name"] for rom in result["roms"]}, {"Super Metroid", "Chrono Trigger"})
        self.assertTrue(all(rom["is_rom"] for rom in result["roms"]))

    def test_installed_and_playtime(self) -> None:
        result = scan(steam_root=self.root)
        games = {g["appid"]: g for g in result["games"]}
        hf = games[220]
        self.assertEqual(hf["status"], "installed")
        self.assertEqual(hf["name"], "Half-Life 2")
        self.assertEqual(hf["size_bytes"], 1500000000)
        self.assertEqual(hf["playtime_minutes"], 250)
        portal = games[340]
        self.assertEqual(portal["status"], "installed")
        self.assertEqual(portal["name"], "Portal")
        self.assertEqual(portal["playtime_minutes"], 0)
        missing = games[400]
        self.assertEqual(missing["status"], "not_installed")
        self.assertIsNone(missing["name"])

    def test_unmounted_sd_cards(self) -> None:
        result = scan(steam_root=self.root)
        sd_games = [g for g in result["games"] if g["status"] == "not_mounted"]
        self.assertEqual(len(sd_games), 2)
        self.assertTrue(all(g["library_label"] == "SD01T" for g in sd_games))
        self.assertEqual({g["appid"]: g["size_bytes"] for g in sd_games}, {48000: 4000000000, 50000: 1200000000})
        self.assertTrue(all(g["name"] is None for g in sd_games))
        libs = {lib["label"]: lib for lib in result["libraries"]}
        self.assertFalse(libs["SD01T"]["mounted"])
        self.assertEqual(libs["SD01T"]["app_count"], 2)
        self.assertFalse(libs["EMPTY"]["mounted"])

    def test_classify_shortcut(self) -> None:
        self.assertEqual(classify_shortcut({"Exe": "/a/b.AppImage"}), (False, "AppImage"))
        self.assertEqual(classify_shortcut({"Exe": "/a/b.sh"}), (False, "Shell script"))
        self.assertEqual(classify_shortcut({"Exe": "/usr/bin/game"}), (False, "Other"))
        self.assertEqual(classify_shortcut({"Exe": '"/usr/bin/flatpak"'}), (False, "Other"))
        self.assertEqual(classify_shortcut({"Exe": '"/run/media/deck/es-de.sh"'}), (False, "Shell script"))
        self.assertEqual(classify_shortcut({"Exe": '"/apps/rpcs3.AppImage_old"'}), (False, "Other"))
        self.assertEqual(
            classify_shortcut({"Exe": "/x/romm-tender/run.sh", "AppName": "Game"}),
            (True, "Shell script"),
        )


if __name__ == "__main__":
    unittest.main()
