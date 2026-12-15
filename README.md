# Checklist lists for Kingdom Hearts

This repository holds the checklist data for the **Checklist** plugin for Decky
Loader on the Steam Deck.

## What the plugin does

Checklist is a helper for completionists. It puts a checklist in the Steam menu
of the game you are playing, so you can see what is still missing without
leaving the game.

The plugin reads your save file and ticks the rows for you. You do not have to
remember what you already did. Open the menu, look at the list, and see what is
left.

For Kingdom Hearts Final Mix the list covers:

- Ansem's Reports, Characters and the 101 Dalmatians
- Treasures, Trinity Marks and the Coliseum
- Keyblades, Staves, Shields, Magic and Summons
- Gummi Ship Blueprints and Missions
- Synthesis Recipes and Mini Games
- All the trophies

## How the progress is read

Most rows come from the save file itself. A few things are not written in the
save, so the plugin reads them from Steam's trophy data, or you tick them by
hand. A row that you must check yourself shows `by hand` and a small pen mark.
Press A on it to tick it, and press A again to clear it.

## The files

- `index.json` tells the plugin which games have a list.
- `kh1fm.json` is the list for Kingdom Hearts Final Mix (AppID 2552430).

The plugin downloads these files when you press **Download lists** in the
panel. If the download fails, the plugin keeps the copy that came with it, so
the checklist always works.

## Adding a game

Add one entry to `index.json`:

```json
{ "id": "kh1fm", "appid": 2552430, "title": "Kingdom Hearts Final Mix",
  "collection": "Kingdom Hearts HD 1.5+2.5 ReMIX", "file": "kh1fm.json" }
```

Then add the list file next to it. A list file has a `save` pattern and a
`sections` array, and every item has a `check` that says where to look in the
save. The plugin repository explains the format in its own README.
