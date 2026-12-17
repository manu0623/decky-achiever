# Achiever checklist lists

This repository holds the checklist lists for **Achiever**, a Decky Loader
plugin for the Steam Deck.

The lists are not tied to one game. Every Steam game can have its own list file,
and Achiever shows the list of the game you are playing. Right now this
repository has four lists: Kingdom Hearts Final Mix, Kingdom Hearts
Re:Chain of Memories, Kingdom Hearts II Final Mix and Kingdom Hearts Birth
by Sleep Final Mix. More games can be added.

## What the Checklist tab does

The Checklist tab in Achiever is a helper for completionists. It puts a
checklist in the Steam menu of the game you are playing, so you can see what is
still missing without leaving the game.

Achiever reads your save file and ticks the rows for you. You do not have to
remember what you already did. Open the menu, look at the list, and see what is
left.

## The lists in this repository

| Game | AppID | File |
| --- | --- | --- |
| Kingdom Hearts Final Mix | 2552430 | `games/kh1fm.json` |
| Kingdom Hearts Re:Chain of Memories | 2552430 | `games/recom.json` |
| Kingdom Hearts II Final Mix | 2552430 | `games/kh2fm.json` |
| Kingdom Hearts Birth by Sleep Final Mix | 2552430 | `games/khbbsfm.json` |

The Kingdom Hearts Final Mix list covers:

- Ansem's Reports, Characters and the 101 Dalmatians
- Treasures, Trinity Marks and the Coliseum
- Keyblades, Staves, Shields, Magic and Summons
- Gummi Ship Blueprints and Missions
- Synthesis Recipes and Mini Games
- All trophies with a Steam equivalent

The Re:Chain of Memories list covers Sora's sleights, the card index and the
characters of both stories, the mini-games and the trophies. All of them come
from the save file, except the trophies, which come from Steam. One save slot
holds one story (Sora or Riku), so the rows of the other story show `—` until
you pick a slot of that story. PlayStation-only trophies with no Steam
equivalent are left out.

The Kingdom Hearts II Final Mix list covers Secret Ansem Reports,
Characters, the Heartless and Nobodies, Treasures, Puzzles, Missions,
Minigames, Limits, Synthesis Recipes, Lists and Materials, Mushroom XIII,
Underworld Cups, Gummi Ship Missions and Blueprints, and all trophies with a
Steam equivalent. Some Characters, Missions and Gummi Ship rows have no proven
save field and are ticked with `✎`; the other rows come from the save file,
except the trophies, which come from Steam.

The Kingdom Hearts Birth by Sleep Final Mix list covers Achievements, Treasures,
Character Files, The Unversed, Command Collection, Game Records, Secret
Reports, Stickers, Flavors, Ice Creams, Finish Commands, Mirage Arena, Unversed
Missions and In-game Trophies for Terra, Ventus and Aqua. The save gives
clear proof for Achievements, the Mirage Arena battles, the arena medal,
battle and time records, Ice Cream Beat clears, Rumble Racing records,
Unversed battle missions and the Clockwork trophy; rows without a proven save
field stay manual with `✎`.
Rows for another character show `—` until you pick a slot of that character.

## How the progress is read

Most rows come from the save file itself. A few things are not written in the
save, so Achiever reads them from Steam's trophy data, or you tick them with
✎. A row that you must check yourself shows `✎`.
Press A on it to tick it, and press A again to clear it.

## The files

- `index.json` tells Achiever which games have a list.
- `games/` holds one file per game, named after the game, for example
  `games/kh1fm.json`. The folder keeps the top of the repository small when
  many games are added.

Achiever downloads these files when you press **Update game checklists** in the
Checklist tab. If the download fails, Achiever keeps the copy that came with
it, so the checklist always works.

## Adding a game

Add one entry to `index.json`:

```json
{ "id": "kh1fm", "appid": 2552430, "title": "Kingdom Hearts Final Mix",
  "collection": "Kingdom Hearts HD 1.5+2.5 ReMIX", "file": "games/kh1fm.json" }
```

Then add the list file next to it. A list file has a `save` pattern and a
`sections` array, and every item has a `check` that says where to look in the
save. The Achiever plugin README explains the format.
