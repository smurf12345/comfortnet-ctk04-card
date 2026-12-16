/*
 * ComfortNet CTK04 Card
 *
 * A Home Assistant Lovelace card for any climate entity, drawn to look and
 * behave like the ComfortNet CTK04 touchscreen thermostat: HOME / FAN /
 * SYSTEM / MENU tabs, the INDOOR / OUTDOOR / STATUS home screen, round
 * set-point arrows, and the blue list screens with Cancel / Help / Done.
 *
 * No build step and no dependencies: drop the file in /config/www and add it
 * as a dashboard resource (type: module), or install it with HACS.
 */

const CARD_VERSION = 'dev'; // replaced with YEAR.MONTH.PATCH by the release workflow
const CARD_TAG = 'comfortnet-ctk04-card';
const EDITOR_TAG = 'comfortnet-ctk04-card-editor';

// ClimateEntityFeature bits (homeassistant/components/climate/const.py).
const FEAT = {
  TARGET_TEMPERATURE: 1,
  TARGET_TEMPERATURE_RANGE: 2,
  TARGET_HUMIDITY: 4,
  FAN_MODE: 8,
  PRESET_MODE: 16,
  SWING_MODE: 32,
};

// Labels as the CTK04 shows them, where it has one. Anything else falls back
// to Home Assistant's own translation of the attribute value.
const MODE_ORDER = ['heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only', 'off'];
const MODE_LABELS = {
  off: 'Off', heat: 'Heat', cool: 'Cool', heat_cool: 'Automatic',
  auto: 'Auto', dry: 'Dry', fan_only: 'Fan Only',
};
const FAN_LABELS = {
  auto: 'Auto', on: 'On', off: 'Off', circulate: 'Circulate',
  low: 'Low', medium: 'Medium', middle: 'Medium', high: 'High',
};
// Fan choices on the real CTK04, offered when the entity reports none of its own.
const DEFAULT_FAN_MODES = ['auto', 'on', 'circulate'];
const ACTION_STATUS = {
  heating: 'heat on', cooling: 'cool on', fan: 'fan on', drying: 'drying',
  defrosting: 'defrost', preheating: 'preheating',
};
// The line under the indoor reading ("following schedule" on the real one).
const PRESET_LINES = {
  schedule: 'following schedule', hold: 'permanent hold', none: '',
  temporary_hold: 'temporary hold', vacation: 'vacation hold',
};

// The two humidity screens. Each is backed by the entity its config key names:
// a number, input_number or humidifier (writable) or a sensor (shown only).
// Humidification falls back to the climate entity's own target humidity.
// switchKey optionally names a switch or input_boolean for Auto / Off.
// range is used when the entity reports none; split is where the bar's two
// colours meet, as a share of that range.
const HUM_SCREENS = {
  dehum: {
    title: 'Dehumidification', key: 'dehumidification_entity', switchKey: 'dehumidification_switch',
    zones: [['ok', 'Comfort Zone'], ['wet', 'Wet']], range: [35, 80], active: 'dehumidifying',
  },
  hum: {
    title: 'Humidification', key: 'humidification_entity', switchKey: 'humidification_switch',
    zones: [['dry', 'Dry'], ['ok', 'Comfort Zone']], range: [10, 55], active: 'humidifying',
  },
};
const HUM_ACTIONS = { humidifying: 'humidifying', drying: 'dehumidifying', idle: 'idle', off: 'off' };

// Thermostat models the card can draw. Only the CTK04 is drawn today; the
// others are listed so the editor and configs can already name them, and they
// show the CTK04 until they get their own look. To add one, give it
// ready: true and whatever differs from the CTK04: its logo text, the layouts
// it comes in, and extra CSS, which goes after the shared styles.
const MODELS = {
  ctk04: { label: 'CTK04', logo: 'ComfortNet', sub: 'CONTROL SYSTEM', layouts: ['horizontal', 'vertical'], css: '', ready: true },
  ctk03: { label: 'CTK03', ready: false },
  ctk02: { label: 'CTK02', ready: false },
};
const DEFAULT_MODEL = 'ctk04';

// How each layout arranges the same pieces. Everything else (list screens,
// dialogs, buttons, behaviour) is shared and laid out by CSS alone: the
// vertical rules in CSS_VERTICAL only move the shared pieces around.
//   page / statusPage: list rows and Equipment Status lines per screen
//   home(p): puts the home-screen pieces from _homeParts() in place
//   arrowsAcross: the set point arrows sit in a row, so ▼ goes first (left)
//   size / grid: what Home Assistant is told about the card's footprint
const LAYOUTS = {
  horizontal: {
    page: 4, statusPage: 7, arrowsAcross: false,
    size: 6, grid: { columns: 12, min_columns: 6 },
    home: (p) => `<div class="panel">
        <div class="left">${p.clock}<div class="spacer"></div>${p.outdoor}${p.status}</div>
        <div class="center">${p.indoor}</div>
      </div>
      <div class="right">${p.setpoints}</div>`,
  },
  vertical: {
    page: 7, statusPage: 13, arrowsAcross: true,
    size: 10, grid: { columns: 6, min_columns: 4 },
    home: (p) => `<div class="panel">
        <div class="top">${p.clock}</div>
        <div class="center">${p.indoor}</div>
        <div class="bottom">${p.outdoor || ''}${p.status}</div>
      </div>
      <div class="right">${p.setpoints}</div>`,
  },
};
const DEFAULT_LAYOUT = 'horizontal';

const COMMIT_DELAY = 1500;
const PENDING_TIMEOUT = 8000;
const CLEAN_SECONDS = 30;

const HELP = {
  home: 'Touch ▲ or ▼ to change the temperature setting. In Automatic, '
    + 'touch HEAT or COOL first to pick which setting the arrows change. '
    + 'Touch a reading to see its history. '
    + 'Touch FAN, SYSTEM or MENU at the top for more settings.',
  system: 'Choose how the system runs: Heat, Cool, Automatic (switches between '
    + 'heating and cooling as needed) or Off. Touch Done to save.',
  fan: 'Auto runs the fan only while heating or cooling. On runs it all the '
    + 'time. Circulate runs it part of the time to mix the air. Touch Done to save. '
    + 'If the thermostat does not report its fan setting, no item is checked, and it may refuse the change.',
  menu: 'Touch an item to open it. Use the arrows to see more items.',
  preset: 'Choose a schedule or hold setting, then touch Done.',
  swing: 'Choose an air direction setting, then touch Done.',
  dehum: 'Touch ◀ or ▶ to set the most humidity you want; above it the system dehumidifies. '
    + 'Auto turns dehumidifying on, Off turns it off. Touch Done to save. More Settings opens the device in Home Assistant.',
  hum: 'Touch ◀ or ▶ to set the least humidity you want; below it the humidifier runs. '
    + 'Auto turns humidifying on, Off turns it off. Touch Done to save. More Settings opens the device in Home Assistant.',
  status: 'Shows what the system is doing right now.',
};

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const cap = (s) => { s = String(s).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const clamp = (v, lo, hi) => Math.min(hi ?? Infinity, Math.max(lo ?? -Infinity, v));

const TRI_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5 21 19H3z"/></svg>';
const TRI_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19 3 5h18z"/></svg>';
const TRI_LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12 19 3v18z"/></svg>';
const TRI_RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12 5 21V3z"/></svg>';
const CLOUD = `<svg class="cloud" viewBox="0 0 220 60" preserveAspectRatio="none" aria-hidden="true">
  <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#c9daf5" stop-opacity=".25"/>
  </linearGradient></defs>
  <g fill="url(#cg)"><ellipse cx="70" cy="44" rx="52" ry="16"/><ellipse cx="112" cy="30" rx="36" ry="22"/>
  <ellipse cx="150" cy="40" rx="44" ry="17"/><ellipse cx="84" cy="30" rx="22" ry="15"/><ellipse cx="180" cy="48" rx="34" ry="11"/></g></svg>`;
const WAVES = `<svg viewBox="0 0 20 16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
  <path d="M7 11a4 4 0 0 1 6 0"/><path d="M4.5 8.5a7.5 7.5 0 0 1 11 0"/><path d="M2 6a11 11 0 0 1 16 0"/></g><circle cx="10" cy="13.4" r="1.3" fill="currentColor"/></svg>`;

// Weather condition icons for the OUTDOOR reading, drawn in the LCD's style.
// Keys are Home Assistant's weather entity states.
const WX_LABELS = {
  'clear-night': 'Clear night', cloudy: 'Cloudy', exceptional: 'Severe weather', fog: 'Fog', hail: 'Hail',
  lightning: 'Lightning', 'lightning-rainy': 'Thunderstorms', partlycloudy: 'Partly cloudy', pouring: 'Pouring',
  rainy: 'Rain', snowy: 'Snow', 'snowy-rainy': 'Sleet', sunny: 'Sunny', windy: 'Windy', 'windy-variant': 'Windy',
};
const wxIcon = (cond, night) => {
  const f = (n) => +n.toFixed(1);
  const sun = (cx, cy, r) => {
    let rays = '';
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4; const c = Math.cos(a); const s = Math.sin(a);
      rays += `<line x1="${f(cx + c * (r + 3.5))}" y1="${f(cy + s * (r + 3.5))}" x2="${f(cx + c * (r + 8))}" y2="${f(cy + s * (r + 8))}"/>`;
    }
    return `<g stroke="#ffc93c" stroke-width="3" stroke-linecap="round">${rays}</g>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffd54a" stroke="#ffb300" stroke-width="1.5"/>`;
  };
  const moon = (cx, cy, r) => `<mask id="wxmask"><rect width="64" height="64" fill="#fff"/>
      <circle cx="${f(cx + r * 0.55)}" cy="${f(cy - r * 0.45)}" r="${f(r * 0.82)}" fill="#000"/></mask>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#f6e9a6" mask="url(#wxmask)"/>`;
  const star = (x, y, s) => { const k = s * 0.28; return `<path fill="#fff6c8" d="M${x} ${y - s}L${x + k} ${y - k}L${x + s} ${y}L${x + k} ${y + k}L${x} ${y + s}L${x - k} ${y + k}L${x - s} ${y}L${x - k} ${y - k}Z"/>`; };
  const cloud = (dx, dy, sc, fill) => `<g transform="translate(${dx} ${dy}) scale(${sc})" fill="${fill}">
    <circle cx="22" cy="34" r="9"/><circle cx="33" cy="26" r="12.5"/><circle cx="44" cy="33" r="9.5"/>
    <rect x="13" y="32" width="40" height="11" rx="5.5"/></g>`;
  const LIGHT = '#f2f6fc'; const MID = '#d3dcea'; const DARK = '#a9b7cd';
  const drops = (pts) => `<g stroke="#5ec8ff" stroke-width="3" stroke-linecap="round">${pts.map(([x, y]) => `<line x1="${x}" y1="${y}" x2="${x - 2.5}" y2="${y + 7}"/>`).join('')}</g>`;
  const flakes = (pts) => `<g stroke="#fff" stroke-width="1.8" stroke-linecap="round">${pts.map(([x, y]) => [0, 60, 120].map((d) => {
    const a = (d * Math.PI) / 180; const c = Math.cos(a) * 3.6; const s = Math.sin(a) * 3.6;
    return `<line x1="${f(x - c)}" y1="${f(y - s)}" x2="${f(x + c)}" y2="${f(y + s)}"/>`;
  }).join('')).join('')}</g>`;
  const hail = (pts) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.8" fill="#e6f4ff" stroke="#8fd3ff" stroke-width="1.2"/>`).join('');
  const bolt = '<path d="M33 34 25 49h7l-4 12 13-16h-7l4-11z" fill="#ffd54a" stroke="#f29c00" stroke-width="1" stroke-linejoin="round"/>';
  const fog = '<g stroke="#dbe4f2" stroke-width="3" stroke-linecap="round"><line x1="12" y1="46" x2="48" y2="46"/><line x1="18" y1="54" x2="54" y2="54"/></g>';
  const wind = (dy) => `<g transform="translate(0 ${dy})" fill="none" stroke="#e3ecf8" stroke-width="3.2" stroke-linecap="round">
    <path d="M6 28h32a6.5 6.5 0 1 0-6.5-6.5"/><path d="M6 38h42a6 6 0 1 1-6 6"/><path d="M12 48h16"/></g>`;
  const up = (fill) => cloud(0, -8, 1, fill);
  const body = {
    sunny: sun(32, 32, 11),
    'clear-night': moon(29, 35, 17) + star(50, 13, 4.5) + star(56, 29, 2.6) + star(40, 7, 2.2),
    partlycloudy: (night ? moon(23, 23, 12) : sun(22, 22, 8.5)) + cloud(6, 8, 0.9, LIGHT),
    cloudy: cloud(12, -6, 0.8, DARK) + cloud(-2, 6, 1, LIGHT),
    fog: cloud(0, -6, 1, MID) + fog,
    rainy: up(LIGHT) + drops([[23, 41], [33, 45], [43, 41]]),
    pouring: up(DARK) + drops([[18, 40], [27, 45], [36, 40], [45, 45]]),
    snowy: up(LIGHT) + flakes([[22, 45], [32, 52], [42, 45]]),
    'snowy-rainy': up(LIGHT) + drops([[23, 40]]) + flakes([[33, 50]]) + drops([[44, 40]]),
    hail: up(LIGHT) + hail([[22, 44], [32, 51], [42, 44]]),
    lightning: up(DARK) + bolt,
    'lightning-rainy': up(DARK) + bolt + drops([[19, 40], [48, 40]]),
    windy: wind(0),
    'windy-variant': cloud(10, -12, 0.75, LIGHT) + wind(8),
    exceptional: '<path d="M32 7 58 53H6z" fill="#ffb300" stroke="#ffb300" stroke-width="3" stroke-linejoin="round"/><rect x="29.6" y="21" width="4.8" height="18" rx="2.4" fill="#16306a"/><circle cx="32" cy="46" r="3" fill="#16306a"/>',
  }[cond] ?? `<rect x="26" y="6" width="12" height="38" rx="6" fill="#eef3fb"/><circle cx="32" cy="48" r="10" fill="#eef3fb"/>
      <rect x="29.5" y="20" width="5" height="26" rx="2.5" fill="#ff5a4a"/><circle cx="32" cy="48" r="6.5" fill="#ff5a4a"/>
      <g stroke="#9fb1cc" stroke-width="1.6"><line x1="38" y1="14" x2="42" y2="14"/><line x1="38" y1="22" x2="42" y2="22"/><line x1="38" y1="30" x2="42" y2="30"/></g>`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
};
const DROP = '<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 1C4 5 1 8 1 11a5 5 0 0 0 10 0c0-3-3-6-5-10z" fill="#5ec8ff"/></svg>';

// Sizes below are written in cqw as measured on the landscape screen (480 x 272
// on the real thermostat). units() turns each into calc(N * var(--u)): --u is
// 1cqw in the horizontal layout and 480/272 cqw in the vertical one, where the
// container is the narrow side. So one size means the same physical size in
// both layouts, and the vertical rules only move pieces, never re-scale them.
const units = (css) => css.replace(/(-?)(\d*\.?\d+)cqw/g, (m, sign, n) => `calc(${sign}${n} * var(--u))`);

// The unit itself, kept out of units() so it is not rewritten in terms of itself.
const CSS_UNIT = '.wrap { --u: 1cqw; } .wrap.v { --u: calc(480cqw / 272); }';

const CSS_BASE = `
:host { display: block; }
ha-card { display: block; overflow: hidden; padding: var(--ctk-card-padding, 12px); }
ha-card.bare { padding: 0; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
button:disabled { cursor: default; }
button:focus-visible { outline: .5cqw solid #ffd54a; outline-offset: .3cqw; }

/* ---- the white housing ---- */
.wrap { container-type: inline-size; margin: 0 auto; max-width: var(--ctk-max-width, 720px); }
.device {
  container-type: inline-size; position: relative;
  padding: 8.6cqw 7.4cqw 7.6cqw; border-radius: 8cqw / 11cqw;
  background: linear-gradient(180deg, #ffffff 0%, #f3f4f6 55%, #e2e4e8 100%);
  box-shadow: inset 0 -.7cqw 1.4cqw rgba(0,0,0,.10), inset 0 .5cqw .7cqw #fff,
    0 .8cqw 2.4cqw rgba(0,0,0,.28), 0 .15cqw .3cqw rgba(0,0,0,.18);
}
.logo { position: absolute; top: 2.3cqw; left: 0; right: 0; display: flex; flex-direction: column; align-items: center;
  color: #8a8e95; font-family: Arial, "Helvetica Neue", sans-serif; pointer-events: none; }
.logo .word { display: flex; align-items: flex-start; font-style: italic; font-weight: 700; font-size: 3.7cqw; line-height: 1;
  letter-spacing: -.05cqw; text-shadow: 0 .12cqw 0 #fff; }
.logo .word svg { width: 2.3cqw; height: 1.9cqw; margin-left: .2cqw; margin-top: -.6cqw; }
.logo .sub { font-size: 1.05cqw; letter-spacing: .25cqw; font-style: italic; margin-top: .25cqw; }
.devname { position: absolute; bottom: 2.3cqw; left: 0; right: 0; text-align: center; color: #9a9ea5;
  font: 600 2.1cqw/1 Arial, sans-serif; letter-spacing: .1cqw; pointer-events: none; }
.bezel { padding: 1.4cqw; border-radius: 2.4cqw; background: linear-gradient(180deg, #e9eaed, #f7f8f9);
  box-shadow: inset 0 .35cqw .9cqw rgba(0,0,0,.22), 0 .15cqw 0 #fff; }
.glass { padding: .55cqw; border-radius: 1.1cqw; background: #0b1530; box-shadow: 0 0 0 .15cqw #b9bcc2; }

/* ---- the LCD ---- */
.screen {
  container-type: inline-size; position: relative; aspect-ratio: 480 / 272; overflow: hidden; border-radius: .7cqw;
  display: flex; flex-direction: column; color: #fff; user-select: none; -webkit-user-select: none;
  font-family: "Frutiger", "Myriad Pro", "Segoe UI", "Helvetica Neue", Arial, sans-serif;
  background: linear-gradient(180deg, #24508f 0%, #18407f 50%, #0f2c60 100%);
}
.screen.blue { background: linear-gradient(180deg, #1c50e2 0%, #1543cc 100%); }
.screen::after { /* faint glass sheen */
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(160deg, rgba(255,255,255,.10) 0%, rgba(255,255,255,0) 38%);
}

.tabs { display: flex; flex: 0 0 auto; height: 8.4cqw; background: linear-gradient(180deg, #24468a 0%, #0c2459 100%);
  border-bottom: .3cqw solid #06173d; }
.tab { flex: 1; border: 0; border-right: .25cqw solid rgba(255,255,255,.38); background: none;
  font-weight: 700; font-size: 3.5cqw; letter-spacing: .12cqw; color: #fff; padding: 0; }
.tab:last-child { border-right: 0; }
.tab.active { background: linear-gradient(180deg, #ffffff, #e9eefb); color: #1240c4; border-radius: .9cqw .9cqw 0 0; }

/* ---- home ---- */
.home { flex: 1; display: flex; gap: 1.4cqw; padding: 1.7cqw; min-height: 0; }
.panel { flex: 1; display: flex; min-width: 0; border-radius: 1.3cqw; border: .3cqw solid rgba(176,200,242,.45);
  background: linear-gradient(180deg, rgba(255,255,255,.08), rgba(255,255,255,.02)); }
.left { width: 47%; padding: 2cqw 2.2cqw; border-right: .3cqw solid rgba(176,200,242,.32); display: flex;
  flex-direction: column; gap: 1.2cqw; min-width: 0; }
.date { font-weight: 700; font-size: 3.35cqw; line-height: 1.1; white-space: nowrap; }
.time { font-weight: 700; font-size: 5.1cqw; line-height: 1; margin-top: -.4cqw; white-space: nowrap; }
.sec { min-width: 0; }
.lbl { font-size: 2.55cqw; color: #d3def4; letter-spacing: .05cqw; line-height: 1.2; }
.sec .lbl { border-bottom: .22cqw solid rgba(255,255,255,.38); padding-bottom: .4cqw; margin-bottom: .5cqw; }
.val { font-size: 3.25cqw; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.val b { font-weight: 700; }
.left .spacer { flex: 1; }
.center { position: relative; flex: 1; min-width: 0; padding: 1.8cqw 2cqw 0; display: flex; flex-direction: column; }
.big { font-weight: 700; font-size: 22cqw; line-height: .86; letter-spacing: -.6cqw; margin-top: .6cqw;
  display: flex; align-items: flex-start; text-shadow: 0 .3cqw .8cqw rgba(0,0,0,.35); }
.big .deg { font-size: 9.5cqw; line-height: 1; margin-left: .4cqw; letter-spacing: 0; }
.big.dim { font-size: 14cqw; opacity: .6; }
.hum { font-size: 3.25cqw; margin-top: 1.1cqw; white-space: nowrap; }
.hum b { font-weight: 700; }
.cloud { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: 11cqw; pointer-events: none; }
.sched { position: absolute; left: 0; right: 0; bottom: .9cqw; border: 0; background: none; padding: .4cqw 0;
  font-weight: 700; font-size: 3.15cqw; color: #fff; text-shadow: 0 .15cqw .4cqw rgba(0,40,110,.9); }
.sched:disabled { opacity: 1; }

.right { flex: 0 0 15.5cqw; display: flex; flex-direction: column; align-items: center; justify-content: space-between;
  padding: .4cqw 0; border-radius: 8cqw; background: linear-gradient(180deg, rgba(0,0,0,.10), rgba(0,0,0,.22)); }
.round { width: 12.4cqw; height: 12.4cqw; border-radius: 50%; padding: 0; display: grid; place-items: center;
  border: .55cqw solid #e6edfa; transition: transform .06s, filter .06s;
  background: radial-gradient(circle at 50% 28%, #6c9be6 0%, #2558b4 42%, #0f2f72 100%);
  box-shadow: 0 .45cqw .9cqw rgba(0,0,0,.5), inset 0 .3cqw .5cqw rgba(255,255,255,.35); }
.round svg { width: 44%; height: 44%; fill: #fff; filter: drop-shadow(0 .2cqw .2cqw rgba(0,0,0,.35)); }
.round:disabled { opacity: .35; }
.setto { text-align: center; line-height: 1; }
.setto .lbl { font-weight: 700; font-size: 2.45cqw; color: #fff; letter-spacing: .1cqw; }
.setto .sp { font-weight: 700; font-size: 6.4cqw; margin-top: .5cqw; }
.setto .sp sup, .chip .sp sup { font-size: .5em; vertical-align: top; position: relative; top: .1em; }
.chips { display: flex; flex-direction: column; gap: .8cqw; width: 100%; padding: 0 .8cqw; }
.chip { border: .28cqw solid transparent; border-radius: 1.4cqw; background: none; padding: .5cqw 0 .6cqw; line-height: 1; }
.chip .lbl { font-weight: 700; font-size: 2.2cqw; letter-spacing: .1cqw; }
.chip.heat .lbl { color: #ffb15e; }
.chip.cool .lbl { color: #8fd3ff; }
.chip .sp { font-weight: 700; font-size: 4.9cqw; margin-top: .3cqw; }
.chip.sel { border-color: #e6edfa; background: rgba(255,255,255,.14); }
.pending .sp, .sp.pending { color: #ffe680; }

/* ---- list screens ---- */
.body { flex: 1; display: flex; gap: 1.6cqw; padding: 1.6cqw 1.8cqw 1.4cqw; min-height: 0; }
.list { flex: 1; display: flex; flex-direction: column; gap: 1.35cqw; min-width: 0; }
.item { height: 7.6cqw; flex: 0 0 auto; border-radius: 1.2cqw; border: .3cqw solid #e6edfa; padding: 0 2cqw;
  background: radial-gradient(ellipse 75% 150% at 50% 15%, #6c9be6 0%, #2558b4 50%, #0f2f72 100%);
  box-shadow: 0 .35cqw .7cqw rgba(0,0,0,.45), inset 0 .25cqw .4cqw rgba(255,255,255,.35);
  text-shadow: 0 .15cqw .2cqw rgba(0,0,0,.35); color: #fff; font-weight: 700; font-size: 3.6cqw;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: filter .06s, transform .06s; }
.item.sel { background: linear-gradient(180deg, #ffffff, #e4ebfb); color: #1240c4; border-color: #fff; text-shadow: none; }
.item.sel::before { content: "\\2713  "; }
.item.empty { background: none; border-color: rgba(217,229,255,.55); border-bottom-color: transparent; box-shadow: none; }
.note { flex: 1; display: grid; place-items: center; text-align: center; font-weight: 700; font-size: 3.5cqw; padding: 2cqw;
  border: .3cqw solid rgba(217,229,255,.6); border-radius: 1.2cqw; }
.pill { flex: 0 0 15cqw; display: flex; flex-direction: column; justify-content: space-between; align-items: center;
  padding: 1.1cqw 0; border: .38cqw solid #fff; border-radius: 8cqw; }
.wht { width: 11.6cqw; height: 11.6cqw; border-radius: 50%; border: 0; padding: 0; display: grid; place-items: center;
  background: radial-gradient(circle at 50% 30%, #ffffff 0%, #e8eefc 100%); box-shadow: 0 .3cqw .6cqw rgba(0,0,0,.35);
  transition: transform .06s, filter .06s; }
.wht svg { width: 46%; height: 46%; fill: #1240c4; }
.wht:disabled { opacity: .35; }
.bar { flex: 0 0 auto; display: flex; gap: 1.5cqw; padding: 0 1.8cqw 1.6cqw; }
.btn { flex: 1; height: 8cqw; border-radius: 1.1cqw; border: .3cqw solid #fff; font-weight: 700; font-size: 3.6cqw;
  line-height: 1; color: #fff; padding: 0 .6cqw; transition: transform .06s, filter .06s; }
.btn.red { background: linear-gradient(180deg, #ff3a3a, #dc0f16); }
.btn.yellow { background: linear-gradient(180deg, #ffbb2b, #f29c00); }
.btn.green { background: linear-gradient(180deg, #1fb64c, #0d9133); }
.btn.ghost { background: linear-gradient(180deg, #2a62f0, #1747d2); }
.btn.spacer { visibility: hidden; }
.barnote { flex: 1; align-self: center; text-align: center; font-size: 2.5cqw; line-height: 1.2; color: #d3def4; }

/* ---- dialog screens ---- */
.dtitle { flex: 0 0 auto; text-align: center; font-weight: 700; font-size: 3.5cqw; padding: 1.4cqw 0 .8cqw; }
.dbody { flex: 1; display: flex; flex-direction: column; gap: 1.3cqw; padding: 0 1.8cqw 1.4cqw; min-height: 0; }
.zones { position: relative; display: flex; gap: .8cqw; height: 5cqw; flex: 0 0 auto; }
.zone { flex: 1; display: grid; place-items: center; font-weight: 700; font-size: 3.2cqw; }
.zone.dry { background: #f39a1d; } .zone.ok { background: #69c22a; } .zone.wet { background: #16b1ea; }
.adj { display: flex; align-items: center; justify-content: space-between; gap: 1.5cqw; flex: 0 0 auto;
  border: .3cqw solid #d9e5ff; padding: .8cqw; }
.rail { position: relative; flex: 1; align-self: stretch; }
/* the setting, in a box that hangs from the zone bar with a point into it */
.hmark { position: absolute; top: -1.6cqw; bottom: -.4cqw; transform: translateX(-50%); display: flex; }
.hmark::before { content: ""; position: absolute; left: 50%; top: -3.6cqw; transform: translateX(-50%);
  border-left: 3cqw solid transparent; border-right: 3cqw solid transparent; border-bottom: 3.9cqw solid #fff; }
.hmark::after { content: ""; position: absolute; left: 50%; top: -2.95cqw; transform: translateX(-50%);
  border-left: 2.55cqw solid transparent; border-right: 2.55cqw solid transparent; border-bottom: 3.3cqw solid #1846d4; }
.hpick { display: flex; flex-direction: column; gap: 1.3cqw; flex: 0 0 auto; }
.hmark .adjval { display: grid; place-items: center; background: #1846d4; border-top-color: #fff; }
.setting { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 1cqw; }
.shead { font-weight: 700; font-size: 3.5cqw; }
.sbtns { display: flex; gap: 2.4cqw; }
.opt { width: 22cqw; height: 8cqw; border-radius: 1cqw; border: .3cqw solid #e6edfa; background: rgba(8,30,110,.25);
  color: #fff; font-weight: 700; font-size: 3.6cqw; padding: 0; transition: transform .06s, filter .06s; }
.opt.sel { background: linear-gradient(180deg, #ffffff, #e4ebfb); color: #1240c4; border-color: #fff; }
.opt:disabled { opacity: .45; } .opt.sel:disabled { opacity: .8; }
.btn.two { font-size: 3.2cqw; line-height: 1.05; }
.sq { width: 7cqw; height: 6.4cqw; border: .3cqw solid #e6edfa; border-radius: .9cqw; padding: 0; display: grid; place-items: center;
  background: radial-gradient(ellipse 90% 110% at 50% 20%, #6c9be6 0%, #2558b4 50%, #0f2f72 100%);
  box-shadow: 0 .35cqw .7cqw rgba(0,0,0,.45), inset 0 .25cqw .4cqw rgba(255,255,255,.35);
  transition: transform .06s, filter .06s; }
.sq svg { width: 55%; height: 55%; fill: #fff; filter: drop-shadow(0 .2cqw .2cqw rgba(0,0,0,.35)); }
.sq:disabled { opacity: .35; }
.adjval { font-weight: 700; font-size: 5.6cqw; border: .3cqw solid #fff; padding: .2cqw 2cqw; min-width: 16cqw; text-align: center; }
.line { text-align: center; font-weight: 700; font-size: 3.4cqw; border: .3cqw solid #d9e5ff; padding: .7cqw; flex: 0 0 auto; }
.row2 { display: flex; align-items: flex-end; gap: 2cqw; flex: 1; min-height: 0; }
.row2 .sec { flex: 1; }
.status-wrap { flex: 1; display: flex; gap: 1.6cqw; min-height: 0; }
.status { flex: 1; border: .3cqw solid #d9e5ff; border-radius: 1.2cqw; padding: 1.2cqw 2cqw; font-size: 3.1cqw; line-height: 1.5;
  overflow: hidden; }
.status .k { color: #d3def4; }
.status .v { font-weight: 700; }

/* ---- overlays ---- */
.overlay { position: absolute; inset: 3cqw 4cqw; z-index: 2; display: flex; flex-direction: column; gap: 2cqw;
  padding: 2.6cqw 3cqw 2.4cqw; border-radius: 1.6cqw; border: .4cqw solid #fff;
  background: linear-gradient(180deg, #1b4fdf, #0f36b0); box-shadow: 0 1cqw 3cqw rgba(0,0,0,.55); }
.overlay h2 { margin: 0; font-size: 3.8cqw; }
.overlay p { margin: 0; flex: 1; font-size: 3.3cqw; line-height: 1.45; overflow: hidden; }
.overlay .bar { padding: 0; justify-content: flex-end; }
.overlay .btn { flex: 0 0 24cqw; }
.msg { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.6cqw;
  text-align: center; padding: 4cqw; }
.msg .t1 { font-weight: 700; font-size: 4.6cqw; }
.msg .t2 { font-size: 3.2cqw; color: #d3def4; word-break: break-all; }
.msg .count { font-weight: 700; font-size: 16cqw; line-height: 1; }
.screen.clean { background: #071330; }

/* ---- touch feedback ---- */
.pressed, button:not(:disabled):active { transform: scale(.95); filter: brightness(1.22); }
.tab.pressed, .tab:not(:disabled):active { transform: none; filter: brightness(1.35); }
.sched.pressed, .sched:not(:disabled):active { transform: none; filter: none; opacity: .7; }
.tap { display: block; width: 100%; border: 0; background: none; padding: 0; text-align: left; color: inherit; }
.tap.inl { display: inline; width: auto; }
.tap.pressed, .tap:not(:disabled):active { transform: none; filter: none; opacity: .7; }

/* ---- outdoor weather ---- */
.wx { display: flex; align-items: center; gap: 1.1cqw; margin-top: .2cqw; }
.wx > .tap { width: auto; }
.wxi { flex: 0 0 auto; width: 9.2cqw; height: 9.2cqw; }
.wxi svg { display: block; width: 100%; height: 100%; overflow: visible;
  filter: drop-shadow(0 .25cqw .35cqw rgba(0,0,0,.4)); }
.wxm { flex: 1; min-width: 0; line-height: 1; }
.wxtop { display: flex; align-items: center; justify-content: space-between; gap: 1cqw; }
.wxtemp { font-weight: 700; font-size: 5.2cqw; line-height: .95; letter-spacing: -.1cqw; white-space: nowrap;
  text-shadow: 0 .2cqw .5cqw rgba(0,0,0,.35); }
.wxdeg { font-size: .62em; vertical-align: top; margin-left: .05em; }
.wx .wxc { display: block; width: 100%; font-size: 2.4cqw; line-height: 1.25; color: #d3def4; margin-top: .1cqw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wxh { flex: 0 0 auto; display: flex; align-items: center; gap: .4cqw; font-size: 3cqw; }
.wxh svg { width: 2.1cqw; height: 2.8cqw; }
`;

// The vertical (portrait) layout: the same housing, LCD and controls, stood on
// end. The screen is 272 x 480, so 56.7cqw here is its full width.
const CSS_VERTICAL = `
.wrap.v { max-width: var(--ctk-max-width, 400px); }
.v .device { padding: 10.4cqw 5.6cqw 11.6cqw; border-radius: 11cqw / 8cqw; }
.v .logo { top: 3.1cqw; }
.v .devname { bottom: 3.2cqw; }
.v .screen { aspect-ratio: 272 / 480; }
.v .tab { font-size: 2.95cqw; letter-spacing: .04cqw; }

/* the housing's status light: amber heating, blue cooling, green fan only */
.led { position: absolute; left: 50%; bottom: 6.6cqw; width: 2.2cqw; height: 2.2cqw; margin-left: -1.1cqw;
  border-radius: 50%; pointer-events: none; background: radial-gradient(circle at 40% 35%, #f4f5f7, #c3c6cc);
  box-shadow: inset 0 .15cqw .3cqw rgba(0,0,0,.25), 0 .1cqw 0 #fff; }
.led.heat { background: radial-gradient(circle at 40% 35%, #ffe2a8, #ff9a1f); box-shadow: 0 0 1.4cqw #ffa32b, 0 0 .4cqw #ff8a00; }
.led.cool { background: radial-gradient(circle at 40% 35%, #d8f1ff, #31a9f2); box-shadow: 0 0 1.4cqw #48b6ff, 0 0 .4cqw #1d8fe0; }
.led.fan { background: radial-gradient(circle at 40% 35%, #dcffd6, #43c443); box-shadow: 0 0 1.4cqw #5fd65f; }

/* home: date and time over INDOOR over OUTDOOR / STATUS, then the arrows in a row */
.v .home { flex-direction: column; gap: 1.6cqw; }
.v .panel { flex-direction: column; }
.v .top { padding: 2cqw 2.4cqw 1.6cqw; border-bottom: .3cqw solid rgba(176,200,242,.32);
  display: flex; align-items: flex-end; justify-content: space-between; gap: 1.5cqw; }
.v .top > div { display: contents; }
.v .time { margin-top: 0; font-size: 4.6cqw; }
.v .date { font-size: 3.05cqw; padding-bottom: .4cqw; }
.v .center { align-items: center; padding: 2cqw 2.4cqw 0; }
.v .center > .tap:first-child { display: flex; flex-direction: column; align-items: center; }
.v .center .lbl { align-self: stretch; }
.v .big { margin-top: 2.2cqw; }
.v .hum { margin-top: 1.4cqw; text-align: center; }
.v .cloud { height: 13cqw; }
.v .sched { bottom: 1.6cqw; }
.v .bottom { display: flex; gap: 2cqw; padding: 1.6cqw 2.4cqw 2cqw; border-top: .3cqw solid rgba(176,200,242,.32); }
.v .bottom > .sec { flex: 1 1 0; align-self: flex-start; }
.v .bottom .val { white-space: normal; }
.v .bottom > .sec:first-child:not(:last-child) { flex-grow: 1.55; }
.v .right { flex: 0 0 15.5cqw; flex-direction: row; padding: 0 1.2cqw; border-radius: 8cqw; }
.v .round { flex: 0 0 auto; width: 11.8cqw; height: 11.8cqw; }
.v .setto { flex: 1; }
.v .setto .sp { font-size: 7cqw; }
.v .chips { flex-direction: row; justify-content: center; gap: 1.2cqw; padding: 0 1.2cqw; }
.v .chip { flex: 1; max-width: 13cqw; }

/* list screens: the scroll arrows move under the list, so the rows get the full width */
.v .body { flex-direction: column; gap: 1.5cqw; }
.v .pill { flex: 0 0 auto; flex-direction: row; justify-content: center; gap: 9cqw; padding: .9cqw 0; }
.v .wht { width: 10.4cqw; height: 10.4cqw; }
.v .bar { flex-wrap: wrap; row-gap: 1.2cqw; }
.v .btn { height: 8.6cqw; font-size: 3.4cqw; }
.v .btn.spacer { display: none; }
.v .barnote { flex: 1 0 100%; order: -1; }

/* dialogs */
.v .dbody.hum-body { justify-content: space-around; padding-bottom: 3cqw; }
.v .hum-body .adj { padding: 1.4cqw; }
.v .zones { height: 6cqw; }
.v .zone { font-size: 2.6cqw; }
.v .adjval { min-width: 12cqw; padding: .2cqw 1.2cqw; }
.v .row2 { flex-direction: column; align-items: stretch; gap: 2.4cqw; flex: 0 0 auto; }
.v .setting { align-items: stretch; }
.v .sbtns { gap: 1.6cqw; }
.v .opt { flex: 1; width: auto; }
.v .status-wrap { flex-direction: column; }
.v .status { font-size: 3cqw; line-height: 1.55; }
.v .overlay { inset: 4cqw 3cqw; }
.v .overlay .btn { flex: 0 0 20cqw; }
`;

const CSS = CSS_UNIT + units(CSS_BASE + CSS_VERTICAL);
const modelCss = new Map();

class ComfortNetCtk04Card extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._screen = 'home';
    this._sel = 'low';          // which set point the arrows change in Automatic
    this._pending = null;       // set points changed here but not yet confirmed by HA
    this._pendingSent = false;
    this._choice = null;        // option picked on a list screen, applied on Done
    this._humChoice = null;
    this._powerChoice = null;   // Auto (true) / Off (false) picked on a humidity screen
    this._scroll = 0;
    this._help = false;
    this._refs = [];
    this._onClick = this._onClick.bind(this);
    this._onDown = this._onDown.bind(this);
    this._onUp = this._onUp.bind(this);
    this.shadowRoot.addEventListener('click', this._onClick);
    this.shadowRoot.addEventListener('pointerdown', this._onDown);
    this.shadowRoot.addEventListener('pointerup', this._onUp);
    this.shadowRoot.addEventListener('pointercancel', this._onUp);
    this.shadowRoot.addEventListener('pointerleave', this._onUp, true);
    this.shadowRoot.addEventListener('contextmenu', (e) => { if (e.target.closest?.('[data-hold]')) e.preventDefault(); });
  }

  // ---------- Lovelace API ----------

  static getConfigElement() { return document.createElement(EDITOR_TAG); }

  static getStubConfig(hass) {
    const entity = Object.keys(hass?.states || {}).find((id) => id.startsWith('climate.')) || '';
    return { entity };
  }

  setConfig(config) {
    if (!config || typeof config.entity !== 'string' || !config.entity.startsWith('climate.')) {
      throw new Error('Set "entity" to a climate entity, e.g. climate.thermostat');
    }
    const layout = config.layout ?? DEFAULT_LAYOUT;
    if (!LAYOUTS[layout]) {
      throw new Error(`"layout" must be ${Object.keys(LAYOUTS).join(' or ')}, not "${layout}"`);
    }
    const model = String(config.model ?? DEFAULT_MODEL).toLowerCase();
    if (!MODELS[model]) {
      throw new Error(`"model" must be one of ${Object.keys(MODELS).join(', ')}, not "${config.model}"`);
    }
    this._config = { show_bezel: true, beep: false, screen_timeout: 60, ...config, layout, model };
    this._screen = 'home';
    this._refs = [];
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const c = this._config;
    if (!c) return;
    const refs = [c.entity, c.outdoor_temperature_entity, c.outdoor_humidity_entity, c.weather_entity,
      c.dehumidification_entity, c.dehumidification_switch, c.humidification_entity, c.humidification_switch]
      .map((id) => (id ? hass.states[id] : undefined));
    const changed = refs.length !== this._refs.length || refs.some((r, i) => r !== this._refs[i]);
    if (!changed && this.shadowRoot.childElementCount) return;
    this._refs = refs;
    this._reconcilePending();
    if (this._holding) this._dirty = true;
    else this._render();
  }

  get hass() { return this._hass; }

  getCardSize() { return this._layout().size; }

  getGridOptions() { return { ...this._layout().grid }; }

  connectedCallback() {
    this._clock = setInterval(() => this._tickClock(), 10000);
  }

  disconnectedCallback() {
    clearInterval(this._clock);
    clearTimeout(this._idleTimer);
    clearInterval(this._cleanTimer);
    this._stopRepeat();
    if (this._pending && !this._pendingSent) this._commit();
  }

  // ---------- model and layout ----------

  // The model drawn: the configured one once it has its own look, else the CTK04.
  _device() {
    const m = MODELS[this._config?.model];
    return m?.ready ? m : MODELS[DEFAULT_MODEL];
  }

  // The configured layout, if the model drawn comes in it.
  _layoutName() {
    const want = this._config?.layout ?? DEFAULT_LAYOUT;
    return this._device().layouts.includes(want) ? want : this._device().layouts[0];
  }

  _layout() { return LAYOUTS[this._layoutName()]; }

  _modelCss() {
    const d = this._device();
    if (!d.css) return '';
    if (!modelCss.has(d)) modelCss.set(d, units(d.css));
    return modelCss.get(d);
  }

  // The housing light, in the vertical layout: what the equipment is doing.
  _ledClass() {
    const act = this._attrs.hvac_action;
    if (act === 'heating' || act === 'preheating') return 'heat';
    if (act === 'cooling') return 'cool';
    if (act === 'fan') return 'fan';
    return '';
  }

  // ---------- state helpers ----------

  get _stateObj() { return this._hass?.states[this._config.entity]; }

  get _attrs() { return this._stateObj?.attributes || {}; }

  _features() { return Number(this._attrs.supported_features) || 0; }

  _unit() { return this._hass?.config?.unit_system?.temperature || '°F'; }

  _step() {
    const s = num(this._attrs.target_temp_step);
    if (s) return s;
    return this._unit() === '°C' ? 0.5 : 1;
  }

  _round(v) { const s = this._step(); return Math.round(v / s) * s; }

  _deadband() {
    const d = num(this._config.deadband);
    if (d !== null && d >= 0) return d;
    return this._unit() === '°C' ? 1 : 2;
  }

  _fmtTemp(v, decimals) {
    v = num(v);
    if (v === null) return '--';
    const d = decimals ?? (this._step() < 1 ? 1 : 0);
    return v.toFixed(d);
  }

  _fmtIndoor(v) {
    v = num(v);
    if (v === null) return null;
    if (this._unit() === '°C') return (Math.round(v * 2) / 2).toFixed(Number.isInteger(Math.round(v * 2) / 2) ? 0 : 1);
    return String(Math.round(v));
  }

  // How the set point(s) work for this entity in its current mode.
  _model() {
    const s = this._stateObj;
    const a = this._attrs;
    if (!s) return { kind: 'none' };
    if (num(a.temperature) !== null) return { kind: 'single', key: 'temperature' };
    if (num(a.target_temp_low) !== null && num(a.target_temp_high) !== null) {
      if (s.state === 'heat') return { kind: 'single', key: 'target_temp_low', range: true };
      if (s.state === 'cool') return { kind: 'single', key: 'target_temp_high', range: true };
      return { kind: 'dual', range: true };
    }
    return { kind: 'none' };
  }

  _value(key) {
    if (this._pending && this._pending[key] !== undefined) return this._pending[key];
    return num(this._attrs[key]);
  }

  _label(attr, value, map) {
    if (value === null || value === undefined) return '--';
    if (map && map[value]) return map[value];
    const h = this._hass;
    if (h?.formatEntityAttributeValue) {
      try {
        const r = h.formatEntityAttributeValue(this._stateObj, attr, value);
        if (r && r !== value) return r;
      } catch (e) { /* fall through */ }
    }
    return cap(value);
  }

  _outdoor() {
    const c = this._config;
    const st = this._hass.states;
    let t = null;
    let h = null;
    if (c.outdoor_temperature_entity) t = num(st[c.outdoor_temperature_entity]?.state);
    if (c.outdoor_humidity_entity) h = num(st[c.outdoor_humidity_entity]?.state);
    const w = c.weather_entity ? st[c.weather_entity] : null;
    if (w) {
      if (t === null) t = num(w.attributes.temperature);
      if (h === null) h = num(w.attributes.humidity);
    }
    if (!c.outdoor_temperature_entity && !c.outdoor_humidity_entity && !w) return null;
    const tEnt = c.outdoor_temperature_entity || c.weather_entity || null;
    const hEnt = c.outdoor_humidity_entity || c.weather_entity || null;
    const cond = w && w.state !== 'unavailable' && w.state !== 'unknown' ? w.state : null;
    return { t, h, tEnt, hEnt, cond, w, wEnt: c.weather_entity || null };
  }

  _statusText() {
    const s = this._stateObj;
    const act = this._attrs.hvac_action;
    if (ACTION_STATUS[act]) return ACTION_STATUS[act];
    if (s.state === 'off') return 'system off';
    return `${(MODE_LABELS[s.state] || cap(s.state)).toLowerCase()} mode`;
  }

  _presetLine() {
    const p = this._attrs.preset_mode;
    if (p === null || p === undefined) return '';
    const key = String(p).toLowerCase().replace(/\s+/g, '_');
    if (key in PRESET_LINES) return PRESET_LINES[key];
    return this._label('preset_mode', p).toLowerCase();
  }

  _hasPresets() { return (this._attrs.preset_modes || []).length > 0; }

  _hasHumidity() {
    return (this._features() & FEAT.TARGET_HUMIDITY) !== 0 || num(this._attrs.humidity) !== null;
  }

  // The entity behind a humidity screen ('dehum' or 'hum'), or null if none:
  // its setting, range and how to change it. readOnly: a sensor, shown only.
  _humSource(kind) {
    const def = HUM_SCREENS[kind];
    const id = this._config[def.key];
    const [lo, hi] = def.range;
    if (id) {
      const s = this._hass.states[id];
      const a = s?.attributes || {};
      const dom = id.split('.')[0];
      if (dom === 'humidifier') {
        return { id, value: num(a.humidity), min: num(a.min_humidity) ?? lo, max: num(a.max_humidity) ?? hi,
          write: 'humidifier.set_humidity', field: 'humidity', action: a.action };
      }
      if (dom === 'number' || dom === 'input_number') {
        return { id, value: num(s?.state), min: num(a.min) ?? lo, max: num(a.max) ?? hi,
          write: `${dom}.set_value`, field: 'value' };
      }
      // A sensor: on ComfortNet a setting of 0 means not enabled.
      return { id, value: num(s?.state), min: lo, max: hi, readOnly: true };
    }
    if (kind === 'hum' && this._hasHumidity()) {
      const a = this._attrs;
      return { id: this._config.entity, value: num(a.humidity), min: num(a.min_humidity) ?? lo,
        max: num(a.max_humidity) ?? hi, write: 'climate.set_humidity', field: 'humidity' };
    }
    return null;
  }

  // What Auto / Off turns on and off: the humidifier itself, else the
  // configured switch. A read-only sensor reports it (0 = off) but cannot change it.
  _humPower(kind, src) {
    if (!src) return null;
    const dom = src.id.split('.')[0];
    if (dom === 'humidifier') {
      const st = this._hass.states[src.id]?.state;
      return { id: src.id, dom, on: st === 'on' ? true : st === 'off' ? false : null };
    }
    const sw = this._config[HUM_SCREENS[kind].switchKey];
    if (sw) {
      const st = this._hass.states[sw]?.state;
      return { id: sw, dom: sw.split('.')[0], on: st === 'on' ? true : st === 'off' ? false : null };
    }
    if (src.readOnly && src.value !== null) return { id: src.id, on: src.value > 0, readOnly: true };
    return null;
  }

  _humStatus(kind, src, power) {
    if (!src) return 'not set up';
    if (src.action && HUM_ACTIONS[src.action]) return HUM_ACTIONS[src.action];
    if (power && power.on === false) return 'off';
    if (kind === 'dehum' && this._attrs.hvac_action === 'drying') return 'dehumidifying';
    return 'idle';
  }

  // ---------- clock ----------

  _dateParts() {
    const now = new Date();
    const loc = this._hass?.locale || {};
    const lang = loc.language || this._hass?.language || 'en-US';
    const opts = {};
    if (loc.time_zone === 'server' && this._hass?.config?.time_zone) opts.timeZone = this._hass.config.time_zone;
    let hour12;
    if (loc.time_format === '12') hour12 = true;
    else if (loc.time_format === '24') hour12 = false;
    try {
      const date = new Intl.DateTimeFormat(lang, { ...opts, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(now);
      const time = new Intl.DateTimeFormat(lang, { ...opts, hour: 'numeric', minute: '2-digit', hour12 }).format(now)
        .replace(/\s?([AP])\.?M\.?/i, (m, ap) => ` ${ap.toLowerCase()}m`);
      return { date, time };
    } catch (e) {
      return { date: now.toDateString(), time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) };
    }
  }

  _tickClock() {
    const r = this.shadowRoot;
    const d = r.querySelector('.date');
    const t = r.querySelector('.time');
    if (!d || !t) return;
    const p = this._dateParts();
    d.textContent = p.date;
    t.textContent = p.time;
  }

  // ---------- rendering ----------

  _render() {
    if (!this._config) return;
    const c = this._config;
    let screen;
    let blue = false;
    const s = this._stateObj;
    if (!this._hass) {
      screen = '<div class="msg"><div class="t1">Starting…</div></div>';
    } else if (!s) {
      screen = `<div class="msg"><div class="t1">Thermostat not found</div><div class="t2">${esc(c.entity)}</div></div>`;
    } else if (s.state === 'unavailable' || s.state === 'unknown') {
      screen = `<div class="msg"><div class="t1">Thermostat unavailable</div><div class="t2">${esc(c.entity)} is ${esc(s.state)}</div></div>`;
    } else if (this._screen === 'clean') {
      screen = this._cleanScreen();
    } else {
      switch (this._screen) {
        case 'system': screen = this._systemScreen(); break;
        case 'fan': screen = this._fanScreen(); break;
        case 'menu': screen = this._menuScreen(); break;
        case 'preset': screen = this._optionScreen('menu', 'preset_mode', this._attrs.preset_modes || [], null, 'preset'); blue = true; break;
        case 'swing': screen = this._optionScreen('menu', 'swing_mode', this._attrs.swing_modes || [], null, 'swing'); blue = true; break;
        case 'dehum': case 'hum': screen = this._humidityScreen(this._screen); blue = true; break;
        case 'status': screen = this._statusScreen(); blue = true; break;
        default: screen = this._homeScreen();
      }
      if (this._help) screen += this._helpOverlay();
    }
    const cls = `screen${blue ? ' blue' : ''}${this._screen === 'clean' ? ' clean' : ''}`;
    const lcd = `<div class="${cls}" part="screen">${screen}</div>`;
    const dev = this._device();
    const vertical = this._layoutName() === 'vertical';
    const wrap = `wrap${vertical ? ' v' : ''}`;
    const led = vertical && s ? `<div class="led ${this._ledClass()}" aria-hidden="true"></div>` : '';
    const body = c.show_bezel === false
      ? `<ha-card class="bare"><div class="${wrap}">${lcd}</div></ha-card>`
      : `<ha-card><div class="${wrap}"><div class="device" part="device">
          <div class="logo"><div class="word">${esc(c.logo_text ?? dev.logo)}${WAVES}</div><div class="sub">${esc(dev.sub)}</div></div>
          <div class="bezel"><div class="glass">${lcd}</div></div>
          ${led}
          ${c.name ? `<div class="devname">${esc(c.name)}</div>` : ''}
        </div></div></ha-card>`;

    // keep keyboard focus across the re-render
    const active = this.shadowRoot.activeElement;
    const focusKey = active?.dataset?.action ? `${active.dataset.action}|${active.dataset.arg ?? ''}` : null;
    this.shadowRoot.innerHTML = `<style>${CSS}${this._modelCss()}</style>${body}`;
    if (focusKey) {
      const [a, g] = focusKey.split('|');
      const el = [...this.shadowRoot.querySelectorAll(`[data-action="${a}"]`)].find((n) => (n.dataset.arg ?? '') === g);
      el?.focus();
    }
    this._dirty = false;
  }

  _tabs(active) {
    const tab = (id, label) => `<button class="tab${active === id ? ' active' : ''}" data-action="tab" data-arg="${id}">${label}</button>`;
    return `<div class="tabs" role="tablist">${tab('home', 'HOME')}${tab('fan', 'FAN')}${tab('system', 'SYSTEM')}${tab('menu', 'MENU')}</div>`;
  }

  // The home screen is the same pieces in every layout; the layout's home()
  // only decides where each one goes.
  _homeScreen() {
    return `${this._tabs('home')}<div class="home">${this._layout().home(this._homeParts())}</div>`;
  }

  _homeParts() {
    const out = this._outdoor();
    return {
      clock: this._clockBlock(),
      indoor: this._indoorBlock(),
      outdoor: out ? this._outdoorBlock(out) : '',
      status: this._tapBlock(this._config.entity, 'Status history',
        `<div class="lbl">STATUS</div><div class="val"><b>${esc(this._statusText())}</b></div>`),
      setpoints: this._setpointControls(this._layout().arrowsAcross),
    };
  }

  _clockBlock() {
    const { date, time } = this._dateParts();
    return `<div><div class="date">${esc(date)}</div><div class="time">${esc(time)}</div></div>`;
  }

  // INDOOR: the big reading and humidity, over the cloud and the schedule line.
  _indoorBlock() {
    const a = this._attrs;
    const indoor = this._fmtIndoor(a.current_temperature);
    const hum = num(a.current_humidity);
    const ent = esc(this._config.entity);
    return `<button class="tap" data-action="info" data-arg="${ent}" aria-label="Indoor temperature history">
      <div class="lbl">INDOOR</div>
      ${indoor !== null
    ? `<div class="big">${esc(indoor)}<span class="deg">°</span></div>`
    : '<div class="big dim">--</div>'}
      </button>
      ${hum !== null ? `<button class="tap hum" data-action="info" data-arg="${ent}"
        aria-label="Indoor humidity history"><b>${Math.round(hum)}%</b> Humidity</button>` : ''}
      ${CLOUD}
      <button class="sched" data-action="screen" data-arg="preset" ${this._hasPresets() ? '' : 'disabled'}
        aria-label="Schedule and hold">${esc(this._presetLine())}</button>`;
  }

  _wxLabel(cond, w) {
    if (WX_LABELS[cond]) return WX_LABELS[cond];
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(w); } catch (e) { /* fall through */ }
    return cap(cond.replace(/-/g, ' '));
  }

  // OUTDOOR: condition icon, temperature, condition text and humidity. Each piece
  // opens the history of the entity it comes from; one entity makes it one button.
  _outdoorBlock(out) {
    const night = this._hass.states['sun.sun']?.state === 'below_horizon';
    const iconEnt = out.cond ? out.wEnt : out.tEnt;
    const ents = [iconEnt, out.tEnt, out.h !== null ? out.hEnt : null].filter(Boolean);
    const wxLabel = out.cond ? 'Weather history' : 'Outdoor temperature history';
    const one = ents.every((e) => e === ents[0]);
    const piece = (ent, cls, label, html) => (one || !ent
      ? `<div class="${cls}">${html}</div>`
      : `<button class="tap ${cls}" data-action="info" data-arg="${esc(ent)}" aria-label="${label}">${html}</button>`);
    const temp = out.t !== null ? `${Math.round(out.t)}<span class="wxdeg">°</span>` : '--<span class="wxdeg">°</span>';
    const row = piece(iconEnt, 'wxi', wxLabel, wxIcon(out.cond, night))
      + `<div class="wxm"><div class="wxtop">${piece(out.tEnt, 'wxtemp', 'Outdoor temperature history', temp)}`
      + (out.h !== null ? piece(out.hEnt, 'wxh', 'Outdoor humidity history', `${DROP}<b>${Math.round(out.h)}%</b>`) : '')
      + '</div>'
      + (out.cond ? piece(iconEnt, 'wxc', wxLabel, esc(this._wxLabel(out.cond, out.w))) : '')
      + '</div>';
    const inner = `<div class="lbl">OUTDOOR</div><div class="wx">${row}</div>`;
    return one && ents.length ? this._tapBlock(ents[0], 'Outdoor history', inner) : `<div class="sec">${inner}</div>`;
  }

  // A home-screen reading that opens its entity's more-info (history) dialog.
  _tapBlock(entity, label, inner) {
    return `<button class="tap sec" data-action="info" data-arg="${esc(entity)}" aria-label="${label}">${inner}</button>`;
  }

  // ▲, the set point(s), ▼. With across, they sit in a row with ▼ on the left.
  _setpointControls(across) {
    const m = this._model();
    const sup = '<sup>°</sup>';
    const p = this._pending;
    const isPend = (k) => (p && p[k] !== undefined ? ' pending' : '');
    let mid;
    if (m.kind === 'dual') {
      const lo = this._value('target_temp_low');
      const hi = this._value('target_temp_high');
      mid = `<div class="chips">
        <button class="chip heat${this._sel === 'low' ? ' sel' : ''}" data-action="sel" data-arg="low" aria-label="Heat setting">
          <div class="lbl">HEAT</div><div class="sp${isPend('target_temp_low')}" data-sp="target_temp_low">${this._fmtTemp(lo)}${sup}</div></button>
        <button class="chip cool${this._sel === 'high' ? ' sel' : ''}" data-action="sel" data-arg="high" aria-label="Cool setting">
          <div class="lbl">COOL</div><div class="sp${isPend('target_temp_high')}" data-sp="target_temp_high">${this._fmtTemp(hi)}${sup}</div></button>
      </div>`;
    } else if (m.kind === 'single') {
      mid = `<div class="setto"><div class="lbl">SET TO</div>
        <div class="sp${isPend(m.key)}" data-sp="${m.key}">${this._fmtTemp(this._value(m.key))}${sup}</div></div>`;
    } else {
      mid = '<div class="setto"><div class="lbl">SET TO</div><div class="sp">--</div></div>';
    }
    const dis = m.kind === 'none' ? 'disabled' : '';
    const up = `<button class="round" data-action="up" data-hold aria-label="Raise setting" ${dis}>${TRI_UP}</button>`;
    const down = `<button class="round" data-action="down" data-hold aria-label="Lower setting" ${dis}>${TRI_DOWN}</button>`;
    return across ? `${down}${mid}${up}` : `${up}${mid}${down}`;
  }

  // Clamp the scroll position to a list of total entries shown per at a time.
  _page(total, per) {
    const maxScroll = Math.max(0, Math.ceil(total / per) * per - per);
    this._scroll = clamp(this._scroll, 0, maxScroll);
    return { start: this._scroll, end: this._scroll + per, maxScroll };
  }

  _scrollPill(maxScroll, what) {
    return `<div class="pill">
        <button class="wht" data-action="scroll" data-arg="-1" aria-label="Previous ${what}" ${this._scroll > 0 ? '' : 'disabled'}>${TRI_UP}</button>
        <button class="wht" data-action="scroll" data-arg="1" aria-label="More ${what}" ${this._scroll < maxScroll ? '' : 'disabled'}>${TRI_DOWN}</button>
      </div>`;
  }

  _list(items) {
    const per = this._layout().page;
    const { start, end, maxScroll } = this._page(items.length, per);
    const page = items.slice(start, end);
    let rows = page.map((it) => `<button class="item${it.sel ? ' sel' : ''}" data-action="${it.action}" data-arg="${esc(it.arg)}"
      ${it.sel ? 'aria-pressed="true"' : ''}>${esc(it.label)}</button>`).join('');
    for (let i = page.length; i < per; i += 1) rows += '<div class="item empty"></div>';
    return `<div class="list">${rows}</div>${this._scrollPill(maxScroll, 'items')}`;
  }

  _bar(buttons) {
    return `<div class="bar">${buttons.map((b) => {
      if (!b) return '<span class="btn spacer"></span>';
      if (b.note) return `<span class="barnote">${esc(b.note)}</span>`;
      return `<button class="btn ${b.cls}" data-action="${b.action}"${b.arg ? ` data-arg="${esc(b.arg)}"` : ''}>${b.label}</button>`;
    }).join('')}</div>`;
  }

  _optionScreen(tab, attr, options, labels, helpKey, note) {
    const current = this._choice ?? this._attrs[attr];
    const items = options.map((o) => ({
      label: this._label(attr, o, labels), action: 'choose', arg: o, sel: o === current,
    }));
    const body = items.length
      ? this._list(items)
      : '<div class="note">Not available on this thermostat</div>';
    this._helpKey = helpKey;
    return `${this._tabs(tab)}<div class="body">${body}</div>
      ${this._bar([{ cls: 'red', label: 'Cancel', action: 'cancel' }, { cls: 'yellow', label: 'Help', action: 'help' },
    note ? { note } : null, { cls: 'green', label: 'Done', action: 'done' }])}`;
  }

  _systemScreen() {
    const modes = [...(this._attrs.hvac_modes || [])];
    modes.sort((x, y) => {
      const ix = MODE_ORDER.indexOf(x); const iy = MODE_ORDER.indexOf(y);
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
    });
    const current = this._choice ?? this._stateObj.state;
    const items = modes.map((m) => ({ label: this._label('hvac_mode', m, MODE_LABELS), action: 'choose', arg: m, sel: m === current }));
    this._helpKey = 'system';
    return `${this._tabs('system')}<div class="body">${this._list(items)}</div>
      ${this._bar([{ cls: 'red', label: 'Cancel', action: 'cancel' }, { cls: 'yellow', label: 'Help', action: 'help' },
    null, { cls: 'green', label: 'Done', action: 'done' }])}`;
  }

  // Does the entity say it takes fan settings? The FAN screen works either way.
  _fanSupported() {
    return (this._features() & FEAT.FAN_MODE) !== 0 && (this._attrs.fan_modes || []).length > 0;
  }

  // The fan_modes option wins; then the entity's own list; then the CTK04's.
  _fanModes() {
    const cfg = this._config.fan_modes;
    if (Array.isArray(cfg) && cfg.length) return cfg.map(String);
    const own = this._attrs.fan_modes;
    if (Array.isArray(own) && own.length) return own;
    return DEFAULT_FAN_MODES;
  }

  _fanScreen() {
    const note = this._fanSupported() ? '' : 'Fan setting not reported';
    return this._optionScreen('fan', 'fan_mode', this._fanModes(), FAN_LABELS, 'fan', note);
  }

  _menuItems() {
    const a = this._attrs;
    const items = [];
    if (this._hasPresets()) {
      const lower = a.preset_modes.map((p) => String(p).toLowerCase());
      const label = lower.includes('hold') || lower.includes('schedule') ? 'Schedule / Hold' : 'Presets';
      items.push({ label, action: 'screen', arg: 'preset' });
    }
    items.push({ label: 'Dehumidification', action: 'screen', arg: 'dehum' });
    items.push({ label: 'Humidification', action: 'screen', arg: 'hum' });
    if ((a.swing_modes || []).length) items.push({ label: 'Air Direction', action: 'screen', arg: 'swing' });
    items.push({ label: 'Equipment Status', action: 'screen', arg: 'status' });
    items.push({ label: 'Clean Screen', action: 'screen', arg: 'clean' });
    items.push({ label: 'History / More Info', action: 'screen', arg: 'moreinfo' });
    return items;
  }

  _menuScreen() {
    this._helpKey = 'menu';
    return `${this._tabs('menu')}<div class="body">${this._list(this._menuItems())}</div>
      ${this._bar([null, { cls: 'yellow', label: 'Help', action: 'help' }, null, { cls: 'green', label: 'Done', action: 'cancel' }])}`;
  }

  // Where a setting sits along the zone bar, kept clear of the arrows.
  _humPct(v, min, max) {
    return clamp(((v - min) / Math.max(1, max - min)) * 100, 9, 91);
  }

  _humidityScreen(kind) {
    const def = HUM_SCREENS[kind];
    const src = this._humSource(kind);
    const power = this._humPower(kind, src);
    const on = this._powerChoice ?? power?.on ?? null;
    const target = this._humChoice ?? src?.value ?? null;
    const fixed = !src || src.readOnly;
    const cur = num(this._attrs.current_humidity);
    let shown = '--';
    if (target !== null) shown = src?.readOnly && target <= 0 ? 'Off' : `${Math.round(target)}%`;
    const pct = target === null || !src ? 50 : this._humPct(target, src.min, src.max);
    const lowOff = fixed || target === null || target <= src.min;
    const highOff = fixed || target === null || target >= src.max;
    const opt = (val, label) => `<button class="opt${on === val ? ' sel' : ''}" data-action="power" data-arg="${val ? 'on' : 'off'}"
      ${on === val ? 'aria-pressed="true"' : ''} ${!power || power.readOnly ? 'disabled' : ''}>${label}</button>`;
    this._helpKey = kind;
    return `<div class="dtitle">${def.title} Settings</div>
      <div class="dbody hum-body">
        <div class="hpick"><div class="zones">${def.zones.map(([c, t]) => `<div class="zone ${c}">${t}</div>`).join('')}</div>
        <div class="adj">
          <button class="sq" data-action="hum" data-arg="-1" data-hold aria-label="Lower ${def.title.toLowerCase()} setting" ${lowOff ? 'disabled' : ''}>${TRI_LEFT}</button>
          <div class="rail"><div class="hmark" style="left:${pct}%"><div class="adjval">${shown}</div></div></div>
          <button class="sq" data-action="hum" data-arg="1" data-hold aria-label="Raise ${def.title.toLowerCase()} setting" ${highOff ? 'disabled' : ''}>${TRI_RIGHT}</button>
        </div></div>
        <div class="line">Indoor Humidity: ${cur === null ? '--' : `${Math.round(cur)}%`}</div>
        <div class="row2">
          <div class="sec"><div class="lbl">STATUS</div><div class="val"><b>${esc(this._humStatus(kind, src, power))}</b></div></div>
          <div class="setting"><div class="shead">Setting</div><div class="sbtns">${opt(true, 'Auto')}${opt(false, 'Off')}</div></div>
        </div>
      </div>
      ${this._bar([{ cls: 'red', label: 'Cancel', action: 'cancel' }, { cls: 'yellow', label: 'Help', action: 'help' },
    src ? { cls: 'ghost two', label: 'More<br>Settings', action: 'info', arg: src.id } : null,
    { cls: 'green', label: 'Done', action: 'done' }])}`;
  }

  _statusLines() {
    const s = this._stateObj;
    const a = this._attrs;
    const u = '°';
    const L = [];
    L.push(['System Mode', this._label('hvac_mode', s.state, MODE_LABELS)]);
    L.push(['Equipment', a.hvac_action ? (ACTION_STATUS[a.hvac_action] || this._label('hvac_action', a.hvac_action)) : 'n/a']);
    if (a.fan_mode !== undefined) L.push(['Fan', this._label('fan_mode', a.fan_mode, FAN_LABELS)]);
    if (num(a.current_temperature) !== null) L.push(['Indoor', `${this._fmtTemp(a.current_temperature, 1)}${u}`]);
    if (num(a.current_humidity) !== null) L.push(['Indoor Humidity', `${Math.round(a.current_humidity)}%`]);
    if (num(a.temperature) !== null) L.push(['Setting', `${this._fmtTemp(a.temperature)}${u}`]);
    if (num(a.target_temp_low) !== null) L.push(['Heat Setting', `${this._fmtTemp(a.target_temp_low)}${u}`]);
    if (num(a.target_temp_high) !== null) L.push(['Cool Setting', `${this._fmtTemp(a.target_temp_high)}${u}`]);
    Object.keys(HUM_SCREENS).forEach((k) => {
      const src = this._humSource(k);
      if (!src || src.value === null) return;
      const off = this._humPower(k, src)?.on === false;
      L.push([`${HUM_SCREENS[k].title}`, off ? 'Off' : `${Math.round(src.value)}%`]);
    });
    if (a.preset_mode !== undefined && a.preset_mode !== null) L.push(['Preset', this._label('preset_mode', a.preset_mode)]);
    if (a.swing_mode !== undefined) L.push(['Air Direction', this._label('swing_mode', a.swing_mode)]);
    const out = this._outdoor();
    if (out && out.t !== null) L.push(['Outdoor', `${Math.round(out.t)}${u}${out.h !== null ? ` / ${Math.round(out.h)}%` : ''}`]);
    if (num(a.min_temp) !== null) L.push(['Range', `${this._fmtTemp(a.min_temp)}${u} – ${this._fmtTemp(a.max_temp)}${u}`]);
    if (s.last_changed) {
      const d = new Date(s.last_changed);
      L.push(['Last Change', d.toLocaleString(this._hass.locale?.language || undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })]);
    }
    return L;
  }

  _statusScreen() {
    const lines = this._statusLines();
    const { start, end, maxScroll } = this._page(lines.length, this._layout().statusPage);
    const page = lines.slice(start, end);
    this._helpKey = 'status';
    return `<div class="dtitle">Equipment Status</div>
      <div class="dbody"><div class="status-wrap">
        <div class="status">${page.map(([k, v]) => `<div><span class="k">${esc(k)}:</span> <span class="v">${esc(v)}</span></div>`).join('')}</div>
        ${this._scrollPill(maxScroll, 'lines')}
      </div></div>
      ${this._bar([null, { cls: 'yellow', label: 'Help', action: 'help' }, null, { cls: 'green', label: 'Done', action: 'cancel' }])}`;
  }

  _cleanScreen() {
    return `<div class="msg"><div class="t1">Screen locked for cleaning</div>
      <div class="count">${this._cleanLeft}</div><div class="t2">Touches are ignored until the count reaches 0</div></div>`;
  }

  _helpOverlay() {
    const key = this._screen === 'home' ? 'home' : this._helpKey;
    return `<div class="overlay" role="dialog" aria-label="Help"><h2>Help</h2><p>${esc(HELP[key] || HELP.home)}</p>
      <div class="bar"><button class="btn green" data-action="help-close">Done</button></div></div>`;
  }

  // ---------- interaction ----------

  _press(el) {
    this.shadowRoot.querySelectorAll('.pressed').forEach((n) => n.classList.remove('pressed'));
    el?.classList.add('pressed');
  }

  _beep() {
    if (!this._config?.beep) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this._ac = this._ac || new AC();
      const ctx = this._ac;
      if (ctx.state === 'suspended') ctx.resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 2700;
      g.gain.setValueAtTime(0.04, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.05);
    } catch (e) { /* no audio */ }
  }

  _touch() {
    clearTimeout(this._idleTimer);
    const t = num(this._config.screen_timeout);
    if (!t || this._screen === 'home' || this._screen === 'clean') return;
    this._idleTimer = setTimeout(() => this._go('home'), t * 1000);
  }

  _go(screen) {
    this._screen = screen;
    this._choice = null;
    this._humChoice = null;
    this._powerChoice = null;
    this._scroll = 0;
    this._help = false;
    this._touch();
    this._render();
  }

  _onDown(ev) {
    if (ev.button !== undefined && ev.button !== 0) return;
    const el = ev.target.closest?.('[data-action]');
    if (!el || el.disabled || this._screen === 'clean') return;
    this._press(el);
    this._beep();
    if (el.dataset.hold === undefined) return;
    ev.preventDefault();
    try { el.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    this._holding = true;
    this._touch();
    const run = () => this._holdStep(el.dataset.action, el.dataset.arg);
    run();
    this._stopRepeat();
    this._repeatDelay = setTimeout(() => {
      this._repeat = setInterval(run, 140);
    }, 500);
  }

  _onUp() {
    this.shadowRoot.querySelectorAll('.pressed').forEach((n) => n.classList.remove('pressed'));
    if (!this._holding) return;
    this._holding = false;
    this._stopRepeat();
    if (this._screen === 'home') this._scheduleCommit();
    if (this._dirty) this._render();
  }

  _stopRepeat() {
    clearTimeout(this._repeatDelay);
    clearInterval(this._repeat);
  }

  _holdStep(action, arg) {
    if (action === 'up') this._adjust(1);
    else if (action === 'down') this._adjust(-1);
    else if (action === 'hum') this._adjustHumidity(Number(arg));
  }

  _onClick(ev) {
    const el = ev.target.closest?.('[data-action]');
    if (!el || el.disabled || this._screen === 'clean') return;
    // Held buttons act on pointerdown; a click with detail 0 is the keyboard.
    if (el.dataset.hold !== undefined) {
      if (ev.detail === 0) {
        this._beep();
        this._holdStep(el.dataset.action, el.dataset.arg);
        if (this._screen === 'home') this._scheduleCommit();
      }
      return;
    }
    if (ev.detail === 0) this._beep();
    this._touch();
    const { action, arg } = el.dataset;
    switch (action) {
      case 'tab':
        if (this._pending && !this._pendingSent) this._commit();
        this._go(arg);
        break;
      case 'screen':
        if (arg === 'moreinfo') { this._moreInfo(); break; }
        if (arg === 'clean') { this._startClean(); break; }
        this._go(arg);
        break;
      case 'choose':
        this._choice = arg;
        this._render();
        break;
      case 'power':
        this._powerChoice = arg === 'on';
        this._render();
        break;
      case 'sel':
        this._sel = arg;
        this._render();
        break;
      case 'scroll': {
        const per = this._screen === 'status' ? this._layout().statusPage : this._layout().page;
        this._scroll += Number(arg) * per;
        this._render();
        break;
      }
      case 'info': this._moreInfo(arg); break;
      case 'help': this._help = true; this._render(); break;
      case 'help-close': this._help = false; this._render(); break;
      case 'cancel': this._go('home'); break;
      case 'done': this._done(); break;
      default: break;
    }
  }

  _done() {
    const s = this._stateObj;
    const a = this._attrs;
    const id = this._config.entity;
    const c = this._choice;
    switch (this._screen) {
      case 'system':
        if (c && c !== s.state) this._call('set_hvac_mode', { entity_id: id, hvac_mode: c });
        break;
      case 'fan':
        if (c && c !== a.fan_mode) {
          this._call('set_fan_mode', { entity_id: id, fan_mode: c }, null,
            this._fanSupported() ? null : 'This thermostat does not accept fan settings yet');
        }
        break;
      case 'preset':
        if (c && c !== a.preset_mode) this._call('set_preset_mode', { entity_id: id, preset_mode: c });
        break;
      case 'swing':
        if (c && c !== a.swing_mode) this._call('set_swing_mode', { entity_id: id, swing_mode: c });
        break;
      case 'dehum':
      case 'hum': {
        const src = this._humSource(this._screen);
        if (!src || src.readOnly) break;
        if (this._humChoice !== null && this._humChoice !== src.value) {
          this._call(src.write, { entity_id: src.id, [src.field]: this._humChoice });
        }
        const pw = this._humPower(this._screen, src);
        if (pw && !pw.readOnly && this._powerChoice !== null && this._powerChoice !== pw.on) {
          this._call(`${pw.dom}.turn_${this._powerChoice ? 'on' : 'off'}`, { entity_id: pw.id });
        }
        break;
      }
      default: break;
    }
    this._go('home');
  }

  _adjust(dir) {
    const m = this._model();
    if (m.kind === 'none') return;
    const a = this._attrs;
    const key = m.kind === 'dual' ? (this._sel === 'high' ? 'target_temp_high' : 'target_temp_low') : m.key;
    const min = num(a.min_temp);
    const max = num(a.max_temp);
    const cur = this._value(key);
    if (cur === null) return;
    const v = clamp(this._round(cur + dir * this._step()), min, max);
    const p = { ...(this._pending || {}) };
    p[key] = v;
    if (m.range) {
      // Keep heat below cool by the dead band, pushing the other one along.
      const db = this._deadband();
      let lo = p.target_temp_low ?? this._value('target_temp_low');
      let hi = p.target_temp_high ?? this._value('target_temp_high');
      if (hi - lo < db) {
        if (key === 'target_temp_low') { hi = clamp(this._round(lo + db), min, max); lo = Math.min(lo, hi - db); }
        else { lo = clamp(this._round(hi - db), min, max); hi = Math.max(hi, lo + db); }
      }
      p.target_temp_low = lo;
      p.target_temp_high = hi;
    }
    this._pending = p;
    this._pendingSent = false;
    clearTimeout(this._commitTimer);
    this._paintSetpoints();
  }

  // Update the set point text without rebuilding the screen (keeps the held button alive).
  _paintSetpoints() {
    this.shadowRoot.querySelectorAll('[data-sp]').forEach((n) => {
      const k = n.dataset.sp;
      n.innerHTML = `${this._fmtTemp(this._value(k))}<sup>°</sup>`;
      n.classList.toggle('pending', !!(this._pending && this._pending[k] !== undefined));
    });
  }

  _scheduleCommit() {
    clearTimeout(this._commitTimer);
    if (!this._pending || this._pendingSent) return;
    this._commitTimer = setTimeout(() => this._commit(), COMMIT_DELAY);
  }

  _commit() {
    clearTimeout(this._commitTimer);
    const p = this._pending;
    if (!p || !this._hass) return;
    const a = this._attrs;
    const data = { entity_id: this._config.entity };
    if (p.temperature !== undefined) data.temperature = p.temperature;
    if (p.target_temp_low !== undefined || p.target_temp_high !== undefined) {
      data.target_temp_low = p.target_temp_low ?? num(a.target_temp_low);
      data.target_temp_high = p.target_temp_high ?? num(a.target_temp_high);
    }
    this._pendingSent = true;
    this._call('set_temperature', data, () => { this._pending = null; this._render(); });
    setTimeout(() => {
      if (this._pending === p) { this._pending = null; this._render(); }
    }, PENDING_TIMEOUT);
  }

  _reconcilePending() {
    const p = this._pending;
    if (!p || !this._pendingSent) return;
    const a = this._attrs;
    const same = Object.keys(p).every((k) => num(a[k]) !== null && Math.abs(num(a[k]) - p[k]) < 0.01);
    if (same) this._pending = null;
  }

  _adjustHumidity(dir) {
    const src = this._humSource(this._screen);
    if (!src || src.readOnly) return;
    const cur = this._humChoice ?? src.value;
    if (cur === null) return;
    const { min, max } = src;
    this._humChoice = clamp(Math.round(cur + dir), min, max);
    // Repaint just the value and marker so a held arrow keeps working.
    const r = this.shadowRoot;
    const val = r.querySelector('.adjval');
    const mk = r.querySelector('.hmark');
    if (val) val.textContent = `${this._humChoice}%`;
    if (mk) mk.style.left = `${this._humPct(this._humChoice, min, max)}%`;
    r.querySelectorAll('.sq').forEach((b) => {
      const d = Number(b.dataset.arg);
      b.disabled = (d < 0 && this._humChoice <= min) || (d > 0 && this._humChoice >= max);
    });
  }

  _call(service, data, onError, failMessage) {
    if (!this._hass) return;
    // 'set_x' is a climate service; 'domain.service' names any other.
    const [domain, svc] = service.includes('.') ? service.split('.') : ['climate', service];
    Promise.resolve(this._hass.callService(domain, svc, data)).catch((err) => {
      this.dispatchEvent(new CustomEvent('hass-notification', {
        bubbles: true, composed: true, detail: { message: `Thermostat: ${failMessage || err?.message || err}` },
      }));
      if (onError) onError(err);
    });
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent('hass-more-info', {
      bubbles: true, composed: true, detail: { entityId: entityId || this._config.entity },
    }));
  }

  _startClean() {
    this._screen = 'clean';
    this._help = false;
    this._cleanLeft = CLEAN_SECONDS;
    clearTimeout(this._idleTimer);
    clearInterval(this._cleanTimer);
    this._render();
    this._cleanTimer = setInterval(() => {
      this._cleanLeft -= 1;
      if (this._cleanLeft <= 0) {
        clearInterval(this._cleanTimer);
        this._go('home');
        return;
      }
      const n = this.shadowRoot.querySelector('.count');
      if (n) n.textContent = this._cleanLeft;
    }, 1000);
  }
}

// ---------- visual editor ----------

const LAYOUT_LABELS = { horizontal: 'Horizontal (as on the wall)', vertical: 'Vertical (portrait)' };

// Built from MODELS and LAYOUTS, so a new model or layout needs no editor change.
// Models not drawn yet are listed but marked; their layouts are the CTK04's.
const editorSchema = (config) => {
  const model = MODELS[config.model] ?? MODELS[DEFAULT_MODEL];
  const layouts = (model.ready ? model : MODELS[DEFAULT_MODEL]).layouts;
  return [
    { name: 'entity', required: true, selector: { entity: { domain: 'climate' } } },
    { name: 'name', selector: { text: {} } },
    { type: 'grid', name: '', schema: [
      { name: 'model', selector: { select: { mode: 'dropdown', options: Object.entries(MODELS).map(([value, m]) => ({
        value, label: m.ready ? m.label : `${m.label} (planned: shows the CTK04 for now)` })) } } },
      { name: 'layout', selector: { select: { mode: 'dropdown', options: layouts.map((value) => ({
        value, label: LAYOUT_LABELS[value] || cap(value) })) } } },
    ] },
    ...EDITOR_SCHEMA,
  ];
};

const EDITOR_SCHEMA = [
  { name: 'outdoor_temperature_entity', selector: { entity: { domain: 'sensor', device_class: 'temperature' } } },
  { name: 'outdoor_humidity_entity', selector: { entity: { domain: 'sensor', device_class: 'humidity' } } },
  { name: 'weather_entity', selector: { entity: { domain: 'weather' } } },
  { type: 'grid', name: '', schema: [
    { name: 'dehumidification_entity', selector: { entity: { domain: ['number', 'input_number', 'humidifier', 'sensor'] } } },
    { name: 'dehumidification_switch', selector: { entity: { domain: ['switch', 'input_boolean'] } } },
    { name: 'humidification_entity', selector: { entity: { domain: ['number', 'input_number', 'humidifier', 'sensor'] } } },
    { name: 'humidification_switch', selector: { entity: { domain: ['switch', 'input_boolean'] } } },
  ] },
  { name: 'fan_modes', selector: { select: { multiple: true, custom_value: true, options: [
    { value: 'auto', label: 'Auto' }, { value: 'on', label: 'On' }, { value: 'circulate', label: 'Circulate' },
    { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }] } } },
  { name: 'show_bezel', selector: { boolean: {} } },
  { name: 'beep', selector: { boolean: {} } },
  { name: 'deadband', selector: { number: { min: 0, max: 10, step: 0.5, mode: 'box' } } },
  { name: 'screen_timeout', selector: { number: { min: 0, max: 600, step: 5, mode: 'box', unit_of_measurement: 's' } } },
];
const EDITOR_LABELS = {
  entity: 'Thermostat (climate entity)',
  name: 'Name under the screen (optional)',
  model: 'Thermostat model',
  layout: 'Layout',
  outdoor_temperature_entity: 'Outdoor temperature sensor (optional)',
  outdoor_humidity_entity: 'Outdoor humidity sensor (optional)',
  weather_entity: 'Weather entity for outdoor readings (optional)',
  dehumidification_entity: 'Dehumidification setting (number, humidifier or sensor)',
  dehumidification_switch: 'Dehumidification Auto / Off switch (optional)',
  humidification_entity: 'Humidification setting (default: the thermostat\'s own)',
  humidification_switch: 'Humidification Auto / Off switch (optional)',
  fan_modes: 'FAN screen choices (optional; default: the thermostat\'s own, else Auto / On / Circulate)',
  show_bezel: 'Show the white thermostat housing',
  beep: 'Beep on touch',
  deadband: 'Minimum gap between heat and cool settings (default 2 °F / 1 °C)',
  screen_timeout: 'Return to the home screen after (0 = never)',
};

class ComfortNetCtk04CardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  async _ensureForm() {
    if (customElements.get('ha-form') || this._loading) return;
    this._loading = true;
    try {
      const helpers = await window.loadCardHelpers?.();
      const card = await helpers?.createCardElement({ type: 'entities', entities: [] });
      await card?.constructor?.getConfigElement?.();
    } catch (e) { /* ha-form normally loads with the editor anyway */ }
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._ensureForm();
      this._form = document.createElement('ha-form');
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
      this._form.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        const cfg = { ...this._config, ...ev.detail.value };
        Object.keys(cfg).forEach((k) => { if (cfg[k] === '' || cfg[k] === null || cfg[k] === undefined) delete cfg[k]; });
        this._config = cfg;
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: cfg }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    const data = { show_bezel: true, beep: false, screen_timeout: 60, model: DEFAULT_MODEL, layout: DEFAULT_LAYOUT, ...this._config };
    this._form.schema = editorSchema(data);
    this._form.data = data;
  }
}

if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, ComfortNetCtk04Card);
if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, ComfortNetCtk04CardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: 'ComfortNet CTK04 Thermostat',
    description: 'A thermostat card that looks and works like the ComfortNet CTK04 touchscreen.',
    preview: true,
    documentationURL: 'https://github.com/smurf12345/comfortnet-ctk04-card',
  });
}

console.info(`%c COMFORTNET-CTK04-CARD %c v${CARD_VERSION} `,
  'color:#fff;background:#1240c4;font-weight:700', 'color:#1240c4;background:#fff');
