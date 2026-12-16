# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Home Assistant Lovelace custom card, `custom:comfortnet-ctk04-card`, that draws any `climate`
entity as the ComfortNet CTK04 touchscreen thermostat. The tabs are HOME / FAN / SYSTEM / MENU, and
list screens have Cancel / Help / Done. It was made for ComfortNet Bridge (`../comfortnet-bridge`) but
works with any climate entity. It is distributed via HACS (`hacs.json`, type Dashboard) and GitHub
releases.

## Layout / architecture

Everything is one vanilla ES module, `dist/comfortnet-ctk04-card.js`, with **no build step and no
dependencies**. The file you edit is the file that ships.

- Top-level constants: `CARD_VERSION` (`'dev'` in the repo), `FEAT` (HA ClimateEntityFeature bits,
  which gate which menu items appear), mode/fan/preset label maps, `HELP` text and inline SVG icons.
- `MODELS` and `LAYOUTS` registries: `model: ctk04|ctk03|ctk02` (only ctk04 is drawn, and the
  others fall back to it) and `layout: horizontal|vertical`. Sizes use the `--u` CSS unit
  (`CSS_UNIT`, container-query based), so one value means the same physical size in both layouts.
  `CSS = CSS_UNIT + units(CSS_BASE + CSS_VERTICAL)`.
- `ComfortNetCtk04Card` (HTMLElement, shadow DOM) holds screen state, rendering and touch handling.
  Setpoint changes are held as pending (shown yellow) and committed `COMMIT_DELAY` (1.5 s) after the
  last touch. List screens change nothing until Done, and the card returns home after `screen_timeout`.
- `ComfortNetCtk04CardEditor` with `EDITOR_SCHEMA` / `EDITOR_LABELS` is the visual editor
  (ha-form). It is registered in `window.customCards` at the bottom.
- Humidity screens use separate entities (`dehumidification_entity`, `humidification_entity` and
  their `*_switch`), because a climate entity has only one target humidity. With ComfortNet Bridge
  they are read-only sensors (no ClimateTalk write command exists).

The README documents every config option and behaviour. Keep it in sync when adding options.

## Testing / QA

There are no automated tests. QA means loading the card in a browser against a mock `hass`. The
demo page was removed from the repo; recover it with `git show 04090bc^:demo/index.html` into a
scratch dir, and point its script src at a local copy of the card JS. Use the browser-automation skill
(needs Node) or Python Playwright with `chromium.launch(channel="msedge")` (uses the installed Edge, no
browser download). Check both layouts.

## Releases

`.github/workflows/release.yml`: every push to `main` touching `dist/**` or `hacs.json` creates a
CalVer tag `YEAR.MONTH.PATCH` (no `v`) and attaches a copy of the JS with `CARD_VERSION` stamped in.
The workflow's `sed` matches the exact line `const CARD_VERSION = '...';`, so keep that form.
