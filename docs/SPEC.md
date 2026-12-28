# SPEC - JuStPaint (JSt)

What the product is and what comes next. The reasons: `decisions.md`
(D-xxx); its section numbers before 2026-12-22 mean the older, longer SPEC:
`git show v1.7.0:docs/SPEC.md`.

## 1. Purpose

The lightest MS Paint there is: JS Paint 1.1.0 with everything that isn't
Paint removed, working fully offline as an installed PWA. Made first for the
owner's daily quick edits on Linux and an Android phone (paste a screenshot,
crop, rotate, annotate, save); published as FOSS for anyone who misses
Paint.

## 2. Principles

- **Lightness:** every feature must justify its bytes, RAM and startup time.
- **Privacy:** no request outside the app's own origin (D-013).
- **Fidelity:** the Win98 UI behaves like upstream / MS Paint 98, the Just UI
  like the current Windows 11 Paint (D-031, D-036).
- **Offline:** after one install the app never needs a server to run (D-007).
- **Simplicity:** vanilla JS, no build step, no frameworks (D-004).

## 3. Platform

- PWA only: no Electron, no Tauri, no native rewrite (D-002).
- Tested: Brave Origin on Linux (KDE Wayland), Brave on Android (D-014).
  Other Chromium browsers should work; Firefox is not a target (no desktop
  install).
- Installed from `https://` or `localhost`, never `file://` (Service Worker).

## 4. What is in

- All tools, menus and dialogs of MS Paint; History, Manage Storage, Get /
  Save Colors, Print, text toolbar, vertical text; touch pan and pinch zoom.
- Files: PNG, JPEG, GIF, BMP, WebP, TIFF; palette files; open, drag and drop,
  paste, "Open with". Saving is a download
  (D-010).
- Two UI families on one engine (D-036), switched live; only the one in use is
  loaded:
  - **Just:** the look and behavior of Windows 11 Paint, light and dark or by the
    system setting: the default (D-067).
  - **Win98:** Classic and Modern, light and dark, and "System" (Modern by
    the system setting, D-032). Changes are fixes only. Phones start in it until
    v2.5.
- English and Polish, both UIs (D-024, D-068).

## 5. What is out, for good

Multi-user, uploads, Load From URL, update pings, Help Topics, speech
recognition, head tracker and dwell clicker, Draw Randomly, history as GIF,
PDF import, other themes and languages, easter eggs, the Electron build
(D-018, D-023 - D-025). Never: AI features, cloud, accounts, telemetry.

## 6. Offline and updates (D-007, D-027)

- The Service Worker stores all of `app/` in one versioned cache,
  same-origin only; `navigator.storage.persist()` protects it and the
  autosaves.
- A new version downloads in the background and starts **only at the next
  launch**, never mid-session. Users see it through Project News and its
  indicator. No popups.

## 7. Hosting (D-005, D-006)

- **Public:** GitHub Pages. On the first launch on `github.io` a notice says
  that GitHub sees the IP address of every online launch.
- **Owner's:** a private HTTPS origin on the home server: static-web-server
  behind a reverse proxy; `scripts/deploy.sh` with a git-ignored
  `scripts/deploy.env` (D-020). The last milestone; then the laptops no
  longer run a local server.
- `sw.js` is served with `Cache-Control: no-cache` where possible.

## 8. Storage and privacy

- No request outside the origin: a test and the CSP (`default-src 'self'`).
- Autosaves (also of pasted screenshots) stay in the browser's storage; the
  README says so and points to Manage Storage.

## 9. Budgets

Method and results: `MEASURE.md`.

| | Limit |
|---|---|
| `app/` size | v2.0: at most 2.6 MB (+400 KB for the Just UI, D-036) |
| Win98 UI: start, heap, renderer memory | not worse because of Just |
| Just UI: start, heap | at most +15 % and +1 MiB over the Win98 UI |
| Old laptop (2nd generation i7) | everyday work and animations without visible stutter |

## 10. Later versions (NOT built until the owner starts the milestone)

In this order (D-029, D-037, D-041):

- **v2.0 - Just** (done): the current Windows 11 Paint in
  the owner's VM, 1:1 in layout, look, behavior and shortcuts, without AI, cloud and
  account features; features the engine lacks are "Coming soon!" dummies
  (`JUST-INVENTORY.md`). Fluent UI System Icons (MIT), system fonts, no
  Microsoft assets.
- **v2.1 - drawing features behind the dummies** (built): soft brush edges (D-070), opacity (D-071),
  a new shape that stays open to changes until a click elsewhere (D-072), the remaining shapes (D-077),
  the brushes with a texture (D-078), outline and fill styles (D-080), a rotate handle on shapes and
  selections (D-081), Recent and History (D-075, D-079).
- **v2.2 - small things after it** (built): a rotate handle on text boxes (D-087), a header with "Check for
  updates" in Project News (D-088).
- **To be thought about again:** Undo that survives a restart (D-079 Am. 1; a prototype exists).
- **v2.5 - Just on a phone** (done, D-090).
- **v3 - layers** (done; D-094, D-095): the panel of Windows 11 Paint, and its keys (D-097).
- **v3.1 - Paint projects** (done, D-098): `.paint` files with all layers, which open in both.
- **v3.2 - small things after layers** (done): What's new with pictures (D-099), an open shape tries styles on (D-100), text and layers on
  a phone (D-101), Ctrl+S into the opened file (D-102).
- **v3.3 - Remove background** (built, not released): a small local algorithm, no AI (D-062, D-105).
- **Publishing:** at the end, or when the owner says so (`RELEASE.md`).
- **Home server** deploy, and moving the owner's autosaves off the old Lite.

## 11. Licenses (D-003)

Our work: GPL-3.0-or-later. JS Paint by Isaiah Odhner and contributors: MIT,
notice kept in `NOTICE`. Libraries keep their own (`NOTICE`,
`app/THIRD-PARTY-NOTICES.txt`). Not affiliated with Microsoft.
