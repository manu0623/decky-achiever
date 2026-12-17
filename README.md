# Achiever

Achiever is a Decky Loader plugin for Steam Deck. Repository:
[manu0623/decky-achiever](https://github.com/manu0623/decky-achiever).

It combines three sections in tabs in the Quick Access Menu, plus a settings
toggle:

- **Backlog**: tracks Steam games, shortcuts and ROM shortcuts, statuses,
  exports and previews. It includes the Completed ribbon switch for the Steam
  library grid.
- **Guide**: shows the running game's achievements and asks Gemini how to get
  an achievement. Set the Gemini API key in the Gemini settings card.
- **Checklist**: shows completion lists for any game with a list in this
  repository. Lists are bundled in `checklist_lists/` and can be updated or
  erased from GitHub. Games with a
  save reader show progress from the save file. Other games use Steam
  achievements and manual ticks with the pencil icon. It includes game search,
  your Steam library list, game and save slot choice. Supported games also get
  a **Checklist** row in their left Steam menu, which opens the full-screen
  checklist.

It does not change the original projects.

## Data locations

- Backlog data: `<Decky plugin settings>/backlog/` and exports in
  `~/Documents/Deck Companion/` (kept from the first builds so existing files
  stay in place). Old Backlog Tracker manual statuses are merged from
  `~/homebrew/data/backlog-tracker/progress.json` when they exist.
- Guide settings and cache: `<Decky plugin settings>/guide/` and
  `<Decky plugin runtime>/guide/`.
- Checklist settings and ticks: `<Decky plugin settings>/checklist/checklist_settings.json`.
  On first start, settings are migrated from `~/homebrew/settings/kh-checklist/settings.json`.

## Build

```sh
bun install
bun run typecheck
bun run build
```

This creates `dist/index.js`.

## Install

Pack these files into one top-level folder (for example `decky-achiever/`) and
install the ZIP with Decky Loader (Developer settings -> Install Plugin from ZIP
file):

```
decky-achiever/
  dist/index.js
  main.py
  py_modules/backlog.py
  py_modules/scanner.py
  py_modules/guide.py
  py_modules/checklist.py
  py_modules/kh_save.py
  checklist_lists/index.json
  checklist_lists/games/*.json
  plugin.json
  package.json
  README.md
```
