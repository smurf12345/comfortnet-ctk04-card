# ComfortNet CTK04 Card
<img width="269" height="177" alt="image" src="https://github.com/user-attachments/assets/c07f001b-5b50-47c8-bf5f-79dbe271eb42" />

A Home Assistant dashboard card that looks and works like the ComfortNet CTK04 touchscreen thermostat. You use it the way you use the real thermostat: touch the round arrows, the HOME / FAN / SYSTEM / MENU tabs and the Cancel / Help / Done buttons.

It works with any `climate` entity. It was made for [ComfortNet Bridge](https://github.com/smurf12345/comfortnet-bridge).

## What it does

| On the card | Home Assistant action |
|---|---|
| ▲ / ▼ on the home screen (tap or hold) | `climate.set_temperature`. The value turns yellow while you change it and is sent 1.5 s after you stop. |
| HEAT / COOL in Automatic (`heat_cool`) | Chooses which setting the arrows change. The two settings are kept at least the dead band apart. |
| SYSTEM | `climate.set_hvac_mode` (Heat, Cool, Automatic, Auto, Dry, Fan Only, Off: whatever the entity offers) |
| FAN | `climate.set_fan_mode`. Lists the entity's fan modes; if it reports none, Auto / On / Circulate (or your `fan_modes`), with "Fan setting not reported" and nothing checked. Done still sends the setting, so the screen starts working as soon as the thermostat accepts it. |
| "following schedule" line, or MENU → Schedule / Hold | `climate.set_preset_mode` |
| MENU → Humidity | `climate.set_humidity` |
| MENU → Air Direction | `climate.set_swing_mode` |
| MENU → Equipment Status | Mode, what the equipment is doing, set points, humidity, outdoor reading |
| MENU → Clean Screen | Ignores touches for 30 seconds |
| MENU → History / More Info | Opens Home Assistant's more-info dialog |

The home screen shows the date and time, indoor temperature and humidity, the STATUS line (`heat on`, `cool on`, `fan on` or `<mode> mode`) and, if you give it a sensor or weather entity, OUTDOOR. With a weather entity, OUTDOOR also shows the current condition (clear night, rain, snow and so on) as an icon and text; partly cloudy shows a moon when `sun.sun` is below the horizon. Touch any reading to open its entity's more-info dialog with its history. Menu items only appear when the entity supports them. On list screens, nothing changes until you touch Done. Cancel, or no touches for a minute, returns to the home screen.

For an entity with a heat/cool range, such as ComfortNet Bridge, the arrows change the heat setting in Heat, the cool setting in Cool, and either one in Automatic.

## Install

**HACS:** add this repository as a custom repository (type *Dashboard*), install it, and reload the browser.

**By hand:** download `comfortnet-ctk04-card.js` from the latest [release](https://github.com/smurf12345/comfortnet-ctk04-card/releases/latest) and copy it to `/config/www/`. Then go to *Settings → Dashboards → ⋮ → Resources* and add `/local/comfortnet-ctk04-card.js` as a *JavaScript module*.

## Configure

Add it from the card picker ("ComfortNet CTK04 Thermostat") and use the visual editor, or in YAML:

```yaml
type: custom:comfortnet-ctk04-card
entity: climate.comfortnet_bridge
name: Hallway                                         # optional, under the screen
outdoor_temperature_entity: sensor.outdoor_temperature  # optional
outdoor_humidity_entity: sensor.outdoor_humidity        # optional
# weather_entity: weather.home                        # optional: condition icon, and any outdoor value not set above
# fan_modes: [auto, on, circulate]  # optional: FAN screen choices, sent as-is to set_fan_mode
show_bezel: true        # false = just the screen
beep: false             # true = short beep on every touch
deadband: 2             # minimum heat-to-cool gap; default 2 °F / 1 °C
screen_timeout: 60      # seconds before returning home; 0 = never
```

You can change the theme with the card-mod or theme variables `--ctk-max-width` (default `720px`) and `--ctk-card-padding` (default `12px`).

## Note

This is an independent project. It is not affiliated with or endorsed by Goodman, Amana, Daikin or Honeywell. ComfortNet is a trademark of its owner.

## Versions

Releases use Home Assistant's calendar scheme, `YEAR.MONTH.PATCH` (for example `2026.12.0`, then `2026.12.1`). Every push to `main` that changes `dist/` or `hacs.json` publishes the next one automatically (see `.github/workflows/release.yml`), and HACS offers it as an update. The version is shown in the browser console when the card loads; a copy taken straight from `main` reports `dev`.
