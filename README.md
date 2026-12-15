# Checklist lists

This repository holds the checklist lists for the **Checklist** plugin for Decky
Loader on the Steam Deck.

The lists are not tied to one game. Every Steam game can have its own list file,
and the plugin shows the list of the game you are playing. Right now this
repository has two lists: Kingdom Hearts Final Mix and Kingdom Hearts
Re:Chain of Memories. More games can be added.

## What the plugin does

Checklist is a helper for completionists. It puts a checklist in the Steam menu
of the game you are playing, so you can see what is still missing without
leaving the game.

The plugin reads your save file and ticks the rows for you. You do not have to
remember what you already did. Open the menu, look at the list, and see what is
left.

## The lists in this repository

| Game | AppID | File |
| --- | --- | --- |
| Kingdom Hearts Final Mix | 2552430 | `games/kh1fm.json` |
| Kingdom Hearts Re:Chain of Memories | 2552430 | `games/recom.json` |

The Kingdom Hearts Final Mix list covers:

- Ansem's Reports, Characters and the 101 Dalmatians
- Treasures, Trinity Marks and the Coliseum
- Keyblades, Staves, Shields, Magic and Summons
- Gummi Ship Blueprints and Missions
- Synthesis Recipes and Mini Games
- All the trophies

The Re:Chain of Memories list covers Sora's sleights, the card index and the
characters of both stories, the mini-games and the trophies. The card index,
characters and mini-games come from the save file. One save slot holds one
story (Sora or Riku), so the rows of the other story show `—` until you pick a
slot of that story. The sleights are stored in the save too, but in an order
that is not matched to the rows yet, so you tick those by hand. The trophies
come from Steam.

## How the progress is read

Most rows come from the save file itself. A few things are not written in the
save, so the plugin reads them from Steam's trophy data, or you tick them by
hand. A row that you must check yourself shows `by hand` and a small pen mark.
Press A on it to tick it, and press A again to clear it.

## The files

- `index.json` tells the plugin which games have a list.
- `games/` holds one file per game, named after the game, for example
  `games/kh1fm.json`. The folder keeps the top of the repository small when
  many games are added.

The plugin downloads these files when you press **Download lists** in the
panel. If the download fails, the plugin keeps the copy that came with it, so
the checklist always works.

## Adding a game

Add one entry to `index.json`:

```json
{ "id": "kh1fm", "appid": 2552430, "title": "Kingdom Hearts Final Mix",
  "collection": "Kingdom Hearts HD 1.5+2.5 ReMIX", "file": "games/kh1fm.json" }
```

Then add the list file next to it. A list file has a `save` pattern and a
`sections` array, and every item has a `check` that says where to look in the
save. The plugin repository explains the format in its own README.
