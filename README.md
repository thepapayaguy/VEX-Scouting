# Braced Scouting

Scouting and match strategy app for VEX V5 Override, built by team 69153C Braced (the app is called Braced Scouting).
Live at https://thepapayaguy.github.io/VEX-Scouting/

## What it does

- **Scout**: one sheet per team per match, scored out of 100 with our rubric (see Guide).
- **Teams**: every Nationals team from our engineering notebook, as a ranked list or a field map
  (programming skills against season average). Each team has a profile combining the notebook
  ("What we've seen", "For us") with the sheets our scouts saved.
- **Match**: enter the four teams in a match (or pick it from our VEX Events schedule) to get
  expected scores and a game plan for us. The plan follows the team's own rules in
  [docs/STRATEGY.md](docs/STRATEGY.md) (the spec: if the code and that page disagree, the page is
  right), and every step shows which rule it comes from.
- **OPR**: expected scores are the sum of the two teams' OPR (points added per match, fitted from this
  season's results on VEX Events). It shows on each team profile and as a sortable column on Teams.
  Regenerate it after each event: `VEX_EVENTS_KEY=... python3 tools/fetch_opr.py` writes `data/opr.json`.
- **Picks**: a ranked pick list for alliance selection that the whole team sees live.
- Works offline once it has been opened (add it to the home screen).

## How data flows

```
Engineering notebook (Google Doc)
   └─ tools/import_notebook.py ─> data/teams.json ─┐
data/overrides.json (hand-edited: our team, play styles) ─┤
data/opr.json (tools/fetch_opr.py, from VEX Events) ──────┤
                                                   ├─> app
Scouts' phones ─ local storage ─ Firebase (optional) ─┤
VEX Events API (optional, key in More) ─> match list ─┘
```

## Project layout

| Path | What it is |
| --- | --- |
| `index.html`, `css/app.css` | App shell, splash screen and styles (brand tokens at the top of the CSS) |
| `js/app.js` | Router, navigation, splash and welcome hand-off |
| `js/ui.js`, `js/install.js` | Shared UI helpers (page header, skeletons, count-up) and the install-app prompt |
| `brand/` | Logo files and the colour and font rules (`BRAND.md`) |
| `js/views/` | One file per screen, including `home.js` (dashboard) and `onboarding.js` (welcome screen) |
| `js/strategy.js` | Match plan rules (pure functions, tested by `node tools/test_strategy.mjs`) |
| `js/rubric.js` | Scouting sheet scoring |
| `js/store.js`, `js/sync.js` | Local storage and Firebase sync |
| `js/vexevents.js` | VEX Events API client |
| `data/` | Team data from the notebook, overrides and robot photos |
| `tools/` | Notebook importer, OPR fetcher (`fetch_opr.py`) and strategy tests |
| `docs/STRATEGY.md` | The team's match strategy rules, which `js/strategy.js` follows |
| `sw.js`, `manifest.webmanifest` | Offline support and home-screen install |

No build step. To run it locally: `python3 -m http.server` in this folder, then open http://localhost:8000.

Setup for Firebase sync, VEX Events, refreshing notebook data and robot photos is in [docs/SETUP.md](docs/SETUP.md).

Built with AI assistance (Claude).
