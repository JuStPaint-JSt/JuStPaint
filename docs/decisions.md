# Decisions (ADR log)

Short records: context -> options -> decision -> date. A changed decision
gets an "Amendment" under it; numbers are never reused.

## D-001 Base version and fork model
- Context: the old Lite (`oldjspaint/`) was stripped from JS Paint
  2024-12-23 by hand with Copilot, by deleting files until it booted; it was
  unstable. Upstream released 1.1.0 "Font Finesse" (2026-04-09); upstream
  releases are about two years apart.
- Options: patch the old Lite; strip 1.1.0 and keep rebasing on upstream;
  strip 1.1.0 as an independent fork.
- Decision: fresh strip of **1.1.0 as an independent fork** - no rebases.
  Commit 1 imports pristine 1.1.0 into `app/`, so
  `diff -r ref/jspaint-1.1.0 app` always shows our total changes. The old
  Lite is a read-only reference for branding (icon, name, About).
- Date: 2026-12-09.
- Amendment (2026-12-09, audit Q10 - factual, decision unchanged): the old
  Lite is based on upstream commit `bc07ca1b` (2025-08-05, between 1.0.0 and
  1.1.0), found by comparing file hashes; files were stripped around
  2025-10-02. "2024-12-23" is only the date of its rewritten news article.

## D-002 Platform: PWA only
- Context: the app must be light, cross-platform and offline.
- Options: PWA in the existing browser; Electron (upstream ships it);
  Tauri (no server, but WebKitGTK on Linux - an extra heavy dependency and
  slower canvas); native Rust rewrite (lowest RAM, but months of work and a
  new app rather than a fork).
- Decision: **PWA only.** The browser is always running anyway, so a PWA
  costs the least. Tauri may be reconsidered only as packaging for other
  OSes; a rewrite is out of scope.
- Date: 2026-12-09.

## D-003 License
- Context: upstream is MIT; the owner wants copyleft.
- Decision: **GPL-3.0-or-later** for the project. 1j01's MIT copyright and
  permission notice is kept (`NOTICE`); third-party libraries keep their own
  licenses. Small fixes useful to upstream may be offered to 1j01 as
  separate MIT patches.
- Date: 2026-12-09.

## D-004 No build step
- Context: upstream 1.1.0 is mostly ES modules and runs without bundling.
- Options: serve sources as-is; esbuild bundle + minify into `dist/`.
- Decision: **serve `app/` as-is** (readable, like the old Lite). Dev-only
  scripts (precache list, measurements, tests) are allowed; nothing they
  produce is required to run the app except the generated precache list.
- Date: 2026-12-09.

## D-005 Primary hosting: owner's home server
- Context: a Service Worker needs a secure context (`https://` or
  `localhost`). The old method (a python server as a systemd service on every
  laptop) does not cover the phone.
- Options: localhost server on each device (phone via Termux); GitHub Pages;
  owner's home server behind a reverse proxy with the owner's existing certificate.
- Decision: **a private HTTPS origin on the home server** (real hostname only in
  git-ignored `scripts/deploy.env`, see D-020): static-web-server container
  behind a reverse proxy, with the owner's certificate that is already trusted
  on all owner devices. Each device installs the PWA once and then runs
  offline. Laptops no longer run servers. `scripts/deploy.sh` rsyncs `app/`.
- Date: 2026-12-09.
- Amendment (2026-12-10, owner): the home server deploy and the migration happen
  last, after every milestone and after publishing (D-029). Until then the
  owner keeps using the old Lite daily.

## D-006 Public hosting and fallback
- Context: other users have no homelab.
- Decision: **GitHub Pages** for the public build, with a first-launch
  banner (only on `*.github.io`) explaining that GitHub logs the IP of every
  online launch. README also documents the old local
  `python -m http.server` method.
- Date: 2026-12-09.

## D-007 Offline and updates
- Context: the owner wants no update server and no interruptions; a
  notification is welcome if it costs nothing.
- Options: fully silent; popup; status-bar note.
- Decision: SW precaches all of `app/` in one versioned cache. A new version
  installs in the background and **activates only on the next launch**
  (never `skipWaiting` mid-session). After activation a small status-bar
  note links to the bundled CHANGELOG. Costs nothing: the SW update check
  is the browser's own mechanism.
- Date: 2026-12-09.
- Amendment (2026-12-10, Phase 3 plan): the update note is **Project News**
  and its news indicator (kept by D-024), not a new status-bar note. A new
  version arrives through the Service Worker together with its news entry
  in `index.html`, so the indicator appears after the update with no new
  code or strings. The bundled CHANGELOG.md is not shown in the app; each
  release writes its "what's new" as a Project News entry. Rejected: a
  status-bar note (new code, a Polish string, and a markdown viewer for
  CHANGELOG.md).

## D-008 Themes
- Decision: keep **Classic Light, Classic Dark, Modern Light, Modern Dark**;
  remove all others. v1 default **Modern Dark**. Following the system
  setting comes after v1; in v2 "New" becomes the default.
- Date: 2026-12-09.

## D-009 Autosave
- Context: autosave keeps pasted screenshots in browser storage.
- Options: keep as upstream; keep only the current image; off.
- Decision: **keep as upstream**, so Manage Storage stays. Documented in
  README/Help.
- Date: 2026-12-09.

## D-010 Saving in Brave
- Context: Brave ships the File System Access API only behind
  `brave://flags/#file-system-access-api`; without it, Save downloads a new
  file. The owner will not enable the flag.
- Decision: the app must work fully **without the flag** (upstream download
  fallback). Help/README mention the flag as optional and Brave's "Ask where
  to save each file before downloading" setting as the flag-free way to
  overwrite files.
- Date: 2026-12-09.

## D-011 v1 scope
- Decision: v1 is **subtraction only** - the keep/remove lists in SPEC 4.
  Allowed additions: SW + manifest, update note, branding, CSP, GitHub Pages
  banner, fixes required by removals.
- Date: 2026-12-09.

## D-012 Removal method
- Context: the old Lite broke because files were deleted until it booted.
- Decision: remove **by evidence**: import graph + every reference (menu,
  code, CSS, assets, strings, help), typecheck + lint + smoke test after each
  removal, one feature per commit with the size delta.
- Date: 2026-12-09.

## D-013 Privacy
- Decision: **zero requests outside the origin** - enforced by a Playwright
  test that fails on any foreign request and by a strict CSP. No telemetry,
  analytics, CDNs, third-party fonts, Firebase or Google services.
- Date: 2026-12-09.

## D-014 Target browsers
- Decision: **Brave Origin** (Linux desktop) and **Brave** (Android). Firefox
  is not targeted.
- Date: 2026-12-09.

## D-015 Testing
- Options: manual checklist only; automated tests.
- Decision: **Playwright** (Node, dev-only) driving the installed Brave
  Origin via `executablePath` - tests the real engine without downloading a
  browser. Plus manual QA scenarios in `docs/QA.md`.
- Date: 2026-12-09.

## D-016 Versions and roadmap
- Decision: v1.0 strip + offline PWA -> v1.5 small improvements -> v2.0
  "New" UI (2021 Windows 11 Paint redesign, no AI) -> v2.5 separate mobile UI
  -> v3 layers. Tags `vX.Y.Z`. Later milestones start only with the owner's
  explicit go.
- Date: 2026-12-09.

## D-017 Name
- Context: "JS Paint Lite" is a working name. "JS Paint" is 1j01's project
  name; the fork will diverge (GPL, new UI).
- Criteria: English, international, memorable "legendary" brand (WinRAR,
  CCleaner, uTorrent, Notepad++); not confusable with JS Paint; no "Win..."
  prefix (reads as Windows); no apostrophes (URLs, package names).
- Candidates: Paint++, uPaint (µPaint), Paintless. Rejected: FOSS Paint (not
  searchable), WiN's Paint (Windows confusion, apostrophe).
- Decision: **TBD before publishing**, after a collision check (GitHub,
  Flathub, AUR, F-Droid, domains).
- Date: 2026-12-09.
- Amendment (2026-12-10, owner): the icon is the old Lite's icon set
  (`oldjspaint/images/icons/*.png`: a flat paint jar with brushes and a page
  with a dotted "JS"). Its "JS" ties the brand to JS, so the final name
  **must reference "JS"**; Paint++, uPaint and Paintless no longer fit. The
  "not confusable with JS Paint" criterion stays: the name needs its own
  word next to "JS", not just "JS Paint" plus a suffix. Only the PNG sizes
  the app uses are ported (the old set's `jspaint.svg` is still upstream's).
  Icon origin and license must be recorded in NOTICE before publishing.
- Amendment (2026-12-10, owner): the icon is the owner's own, made with AI
  image tools (Copilot / ChatGPT); NOTICE says so. The old PNGs are
  off-center (left margin 28 px, right 56 px at 512 px); Phase 4 re-centers
  them from the 512 px master, no redraw.
- Decision (2026-12-10, owner): name **JuStPaint**, short name **JSt**
  (manifest `short_name`, launcher label). Reading: "JS Paint without the
  Pain. Just paint." - that line is the About tagline. Collision check
  (web search, DNS): "Just Paint", a 2011 iOS kids app (ABCiSoft), and
  "JustPaint", a dead 2011 J2ME project on SourceForge; justpaint.com/.app/
  .org/.net are registered. No paint app named JuStPaint on GitHub, Flathub
  or F-Droid in search results. Accepted: different platforms and spelling,
  and the app needs no own domain (D-006). Visible texts are renamed once,
  in Phase 4 (D-024); storage keys (`"jspaint theme"`...) stay, they are not
  visible. The window title stays "untitled - Paint" (MS Paint fidelity).
  The About version is the milestone version, `1.0.0` (D-016).
- Amendment (2026-12-10, owner, after QA Q20): the tagline becomes
  "JS Paint without the Pain - **JSt**. Just paint." ("JSt" in bold in
  About), so it spells out where the short name comes from. README uses the
  same text.
- Amendment (2026-12-11, owner): **JuStPaint (JSt) is the final name.**
  The collision check is repeated before publishing; the "Just" UI
  (D-031) takes its name from it.

## D-018 File formats
- Decision: keep everything upstream supports; libraries for exotic formats
  are listed with their size in the audit and the owner decides.
- Date: 2026-12-09.
- Amendment (2026-12-09, after the audit, Q1): **PDF import is removed**
  together with pdf.js (2.8.335, 12 MB, 338 files, affected by
  CVE-2024-4367). Options were: remove; keep the trimmed core (+2.0 MB) with
  `isEvalSupported: false`; core + cmaps (+3.2 MB). MS Paint never opened
  PDFs and an old PDF parser is the largest attack surface in the app.
  Kept: bmp.js, UPNG + pako, UTIF, anypalette. gif.js and ImageTracer go
  with their only users (Render History As GIF, Speech Recognition).

## D-019 Workflow and documentation
- Context: the owner's other project (Linux ADB Control) proved a workflow:
  plan-first gates, PROGRESS.md as source of truth, ADR log, stuck protocol,
  DoD, code-review passes, measured optimization.
- Decision: adopt it (see the project rules), with one change: "Next steps" in
  PROGRESS.md is capped at ~25 lines - finished work moves to phase
  sections, so a session can resume by reading only that section.
- Date: 2026-12-09.

## D-020 No personal infrastructure in the repo
- Decision: IPs, ports, hostnames, usernames and personal images never go
  into the repo. Deploy settings live in git-ignored `scripts/deploy.env`;
  `scripts/deploy.env.example` is committed. Checked again before publishing.
- Date: 2026-12-09.

## D-021 Repository setup: git identity and file sync
- Context: Phase 0 bootstrap. No global git identity on the dev machine; the
  project folder lives inside a file-synced directory.
- Options (identity): real name/email now; GitHub noreply now; a neutral
  local placeholder now and decide before publishing.
- Decision (identity): per-repo `user.name "WiN"`, `user.email`
  set to a local placeholder. Before publishing, decide the final identity and, if
  needed, rewrite history (e.g. GitHub noreply address).
- Options (sync): exclude `.git` from file sync; move the repo out of
  file sync; keep `.git` synced.
- Decision (sync): `.git` stays synced. The owner works on one machine at a
  time and waits for sync before switching. `node_modules`, `test-results`,
  `playwright-report` and `captures` are excluded in the sync client by
  the owner.
- Decision (.gitignore): `.vscode/` is ignored only at the repo root
  (`/.vscode/`), so the import commit is an exact copy of upstream;
  `app/.vscode/` is removed in Phase 2.
- Date: 2026-12-09.
- Amendment (2026-12-19, D-038): the identity is the owner's GitHub
  noreply address, applied to the whole history.

## D-022 Baseline runtime metrics timing
- Context: SPEC 10 runtime metrics (cold start, JS heap, renderer PSS) need
  Playwright/CDP; Node was not installed when the Phase 1 plan was made.
- Options: A) measure them at the start of Phase 2, after the test tooling
  is set up and before the first removal; B) install Node and measure in
  Phase 1; C) a hand-written Python CDP client now.
- Decision: A. Size and file count are measured in Phase 1. The baselines
  (`oldjspaint/`, `ref/`) are read-only, so results do not depend on when
  they are taken. No throwaway tooling.
- Date: 2026-12-09.

## D-023 Audit-driven removals and fixes (v1)
- Context: the Phase 1 audit (`AUDIT.md` sections 3 and 11) found items not
  named in SPEC 4.2. The owner approved the keep/remove table and Q2-Q9.
- Decisions:
  - Q2: RTL stylesheets (`layout.rtl.css`, os-gui and 98.css `.rtl.css`) are
    removed with the languages (only Arabic and Hebrew used them).
  - Q3: seasonal features are removed - Winter forced in December (+ the
    "grinch" button) and the pride-month icon in June. The saved theme
    choice always wins.
  - Q4: easter eggs `konami.js` and `vaporwave-fun.js` (load YouTube) are
    removed. `help/vaporwave.js` (local cloud animation of the Help start
    page) stays.
  - Q5: File > Exit calls `window.close()` (closes the installed PWA window)
    and does nothing if the browser refuses; no redirect to 98.js.org.
  - Q6: MS tile / Apple / Safari pinned-tab icons, `browserconfig.xml` and
    og/twitter meta tags are removed now; the manifest screenshot is
    replaced in Phase 4 (branding).
  - Q7: all source maps (`*.map`) are removed.
  - Q8 (owner left it to the assistant): `app/src/globals.d.ts` stays where it is.
    It only declares types for the typecheck (`tsc`); the browser never
    requests it. Moving it would only change upstream layout; its entries
    for removed features are deleted with each feature.
  - Q9: the unsupported-browser page keeps its text but drops the links to
    Firefox/Chrome/Edge download pages.
  - Also approved: website pages (`about.html`, `privacy.html` and their
    assets), dev tooling and dev scripts inside `app/`, `svg-paint/`,
    unreferenced assets (`images/modern/cursors/*.cur`, unused message-box
    icon variants), the `#news` HTML and the update check.
- Removal order: AUDIT.md 10.2, one commit per item.
- Date: 2026-12-09.
- Amendment (2026-12-09, D-025): Help Topics is removed, so
  `help/vaporwave.js` (Q4) goes with it.
- Amendment (2026-12-10, after QA Q14m): the upstream dev overlay
  `#compare-reference` / `#compare-reference-tool-windows` (Win98 screenshot
  over the app, wheel changes its opacity) was not on the list and was kept
  in step 19 because it is referenced. Options: keep it as a dev tool;
  remove it. Decision: **remove** it with both
  `images/mspaint-win98-reference*.png` - a fidelity check for upstream
  developers, nothing a user needs, and bytes in the precache.

## D-024 Project News, external links, languages, upstream references
- Context: before removal step 5 (R12) the owner reviewed the Extras menu.
  SPEC 4.2 listed Project News, the GitHub and Donate links and all
  languages except English for removal.
- Decisions:
  - **Project News stays** (menu item, window, news indicator). Upstream's
    news entries are replaced by one placeholder entry; real text is written
    at release time. Removed: the update check (`fetch` of
    `https://jspaint.app/?news` on every start), the "visit jspaint.app"
    paragraph, the `test-news*` pages. Why no remote news source (e.g.
    GitHub Pages): the Service Worker (D-007) already delivers a new version
    together with its news, with no extra request. Whether Project News
    also serves as the D-007 update note is decided in Phase 3.
  - **GitHub menu item:** removed now; re-added in the branding step with
    the owner's repository URL once the name is decided (D-017).
  - **Donate menu item:** removed now; re-added at publishing if the owner
    has a donation account by then.
  - **Languages:** the Language menu stays with **English and Polish** only;
    all other translations and the RTL stylesheets (D-023 Q2) are removed.
    Language selection behaves as upstream (saved choice, else the browser
    language, else English). Every UI string added later needs a Polish
    translation.
  - **Upstream references:** links and contact points of JS Paint / 1j01
    (jspaint.app, github.com/1j01, PayPal, "report an issue" texts) are
    removed or replaced by the removal steps. Renaming "JS Paint" in visible
    texts (title, About, manifest, Help) is done once, in the branding step
    after D-017. 1j01's MIT copyright notice always stays (D-003): About
    keeps "Based on JS Paint by Isaiah Odhner (MIT)".
- Date: 2026-12-09.
- Amendment (2026-12-10, after QA Q14j): upstream's Polish translation comes
  from Polish Windows 98, so strings added by JS Paint (Extras, History,
  Themes, Language, Manage Storage, Project News, Fullscreen, theme names,
  status bar descriptions, ~45 of 243 strings) show in English. Options:
  list it under "Later versions"; fill the gaps in v1. Decision: **fill the
  gaps in v1** - a data-only change in `localization/pl/localizations.js`
  (no code), done as its own step after the Phase 2 removals, before the
  phase code review. Access keys stay upstream: an English access key
  missing from the Polish label is shown as a suffix ("Plik (F)"), so
  Alt+letter works the same in every language.
- Amendment (2026-12-10, step 20): the claim above was wrong. Upstream
  `localize()` returns the Polish label without the "&" ("Plik (F)",
  "Edycja"), so in Polish no Alt+letter or menu letter worked (checked on
  pristine `ref/`); only Extras did, because it stayed English. Data alone
  cannot fix it: ~20 labels share their text with non-access-key uses
  ("Save" as a button). Options: leave it as upstream; mark only the new
  strings; fix the lookup. Decision (owner: "fix all"): **fix the lookup**
  in `app-localization.js` - the English access key stays, marked in the
  Polish text when it has that letter ("&Edycja"), otherwise as a suffix
  ("Plik (&F)"). Translating "Extras" also needs `app.js` to find the
  Extras menu by its localized key (upstream looked for "E&xtras"). The
  language item description drops the English language name ("Zmienia
  język programu."), since the names are not localized.
- Amendment (2026-12-10, Phase 4): the name is decided (D-017), but the
  owner's repository does not exist yet (local only until publishing). The
  GitHub menu item comes back at publishing, with the real repository URL,
  so v1 never links to a missing page. About links to the owner's GitHub
  profile (owner's request).

## D-025 Remove Help Topics
- Context: SPEC 4.1 kept Help Topics (offline). The `help/` pages are the
  original MS Paint help ("(c) 1998 Microsoft Corporation, all rights
  reserved") - a legal risk in a GPL repository - and the viewer costs
  ~0.5 MB (`help.js`, the pages, viewer icons and CSS).
- Options: keep Help Topics; remove it and make "About" a top-level menu
  button; remove it and keep the Help menu with "About Paint" only.
- Decision: **Help Topics is removed** (menu item, viewer `help.js`, help
  pages, viewer icons and CSS, F1 shortcut). The **Help menu stays with one
  item, "About Paint"** - a Win98 menu bar always opens a list, and a
  top-level action would need new os-gui `MenuBar` code (v1 is
  subtraction). F1 is not rebound to About (that would be new behavior).
  The status bar's default text "For Help, click Help Topics on the Help
  Menu." is dropped (it points to a removed item); the status bar is empty
  until a menu item or tool shows its description.
- Kept: the `help/p_*.png|gif` icons that the History window and undo
  entries use (`get_help_folder_icon`, `get_icon_for_tool`). They stay in
  `help/` so no call site changes.
- Amends D-023 Q4: `help/vaporwave.js` goes with the Help start page.
- SPEC 8 and 9: storage and Save-flag notes live in the README only.
- Date: 2026-12-09.

## D-026 Optimization milestone; upstream bugs found in QA stay deferred
- Context: Q14m showed Chromium `willReadFrequently` performance warnings;
  Q14o hit "Unhandled Rejection. TypeError: Element is not connected" when
  View Bitmap is chosen from the menu with the keyboard. Both reproduce on
  pristine 1.1.0; fixing them changes behavior, which v1 (subtraction)
  does not allow.
- Options: fix in v1; defer to SPEC "Later versions".
- Decision: **defer**. SPEC 12 gets a new **Optimization pass** milestone
  (performance, memory, code simplicity, dependency/code updates; version
  not assigned) holding the `willReadFrequently` item. The View Bitmap bug
  joins the other upstream bug under v1.5.
- Date: 2026-12-10.

## D-027 Offline PWA design (Phase 3)
- Context: SPEC 6 and D-007 set the goals (offline after one install,
  updates only on the next launch); this fixes how.
- Decisions:
  - **Precache list:** a dev script `scripts/gen-sw.mjs` writes `app/sw.js`
    with every file of `app/` and a cache version = hash of their content.
    The generated file is committed (no build step, D-004); a test fails if
    it is stale.
  - **Service Worker:** install = precache into `paint-<hash>`, no
    `skipWaiting`; activate = delete other caches + `clients.claim()` (safe:
    a waiting worker activates only when no old window is open, and on the
    first install it makes the first session work offline too); fetch =
    cache-first for same-origin GET, navigations answered with the cached
    `index.html`; everything else goes to the network untouched.
  - **Registration** and `navigator.storage.persist()` in a small
    `src/pwa.js`.
  - **Manifest:** `scope` and `start_url: "./"`; no `id` (it would resolve
    against the origin root, so two apps under one github.io origin could
    clash; the default, the full start URL, is right). `file_handlers` uses
    `launch_type: "multiple-clients"`: one window per opened file, like MS
    Paint.
  - **Deploy order** (from the Phase 3 review): the deploy uploads `sw.js`
    last (or swaps the folder atomically); a browser that sees the new
    `sw.js` while old files are still on the server would cache a mix of
    versions under the new hash.
  - **Cache names** include the scope (`paint <scope> <version>`): Cache
    Storage is per origin, so copies of the app under one origin must not
    delete each other's caches. `file_handlers` plus a
    `launchQueue` consumer are tried (owner: yes); kept only if "Open with"
    works with installed Brave on KDE (Chromium registers handlers through
    `xdg-mime` and the app's `.desktop` file).
  - **CSP:** `script-src 'self'`, `img-src 'self' data: blob:`,
    `connect-src 'self' data: blob:`, `font-src 'self'`, `object-src 'none'`,
    `base-uri 'self'`; no YouTube, Firebase or Google entries. `style-src`
    keeps `'unsafe-inline'`: `style=` attributes in HTML and JS templates
    need it, and removing them is a refactor, not subtraction.
- Date: 2026-12-10.
- Amendment (2026-12-10, owner QA Q1a passed): "Open with" works in
  installed Brave Origin on KDE (PNG, JPEG, BMP; two files open two
  windows), so `file_handlers` and the `launchQueue` consumer stay.

## D-028 Em-dash in upstream Polish strings
- Context: the UI rule (project rules) says ASCII `-`, never an em-dash. Four
  Polish strings inherited from upstream use `—`: "Paint — i&nformacje" /
  "Paint — informacje" (Help menu and About window title) and two error
  messages about read-only / write-only properties.
- Options: replace with " - " (follow the rule); keep (fidelity to Polish
  Windows 98, whose Paint uses the em-dash there).
- Decision (owner): **keep** them. The ASCII rule applies to text we write;
  upstream localization strings that mirror Windows 98 stay as they are.
- Date: 2026-12-10.

## D-029 Milestone order; the home server deploy comes last
- Context: Phase 5 was the home server deploy and migration, Phase 6 the audit and
  v1.0.0. The owner wants to finish the app first.
- Options: deploy v1.0.0 to the home server right away (a stable daily version
  while development goes on); deploy only when the app is finished.
- Decision (owner): order is **v1.0.0** (audit, final metrics, owner QA,
  tag; Phase 5) -> **v1.5** -> **Optimization pass** (before v2, so v2 starts
  from updated libraries and a fresh measurement) -> **v2.0** -> **v2.5** ->
  **v3** -> **publishing** (GitHub, GitHub Pages) -> **home server deploy and
  migration**. Each milestone after v1.0.0 still starts only on the
  owner's explicit go, with its own plan. Until the deploy, the owner keeps
  the old Lite for daily use; dev origins hold no real work.
  Phone QA for v1 uses `adb reverse` to the dev server (localhost is a
  secure context), so no home server is needed.
- Date: 2026-12-10.
- Amendment (2026-12-13, D-037): publishing moves up to right after v2.0
  stage D. New order: v2.0 stages A-D -> **publishing** -> v2.0 stages
  E-F -> v2.1 -> v2.5 -> v3 -> home server deploy and migration (still last).

## D-030 Privacy and security audit findings A1-A4
- Context: the Phase 5 audit (`AUDIT.md` 12.1) found four items that need
  the owner. A1 and A2 are upstream bugs; fixing them changes behavior,
  which v1 (subtraction, D-026) normally defers.
- Options: per finding, fix in v1.0.0 or defer (A1, A2 to v1.5; A3 leave as
  is; A4 to the Publishing milestone).
- Decision (owner, all recommendations): **fix all four in v1.0.0**. A1 and
  A2 are an explicit exception to D-026: a tab frozen for good by a broken
  file, and an "Internal application error" for a file MS Paint would just
  refuse, are not fidelity worth keeping.
  - **A1:** PNG data is inflated with pako (already loaded for UTIF.js and
    the PNG encoder) instead of UPNG.js's own inflater, which loops forever
    on a broken deflate stream. Done by overriding `UPNG.inflateRaw` from
    our code; `lib/UPNG.js` stays unedited. Raw inflate, as before: the
    zlib header and Adler-32 are still not checked, so files that open
    today keep opening. Two more freezes of the same kind, found while
    fixing it, are closed the same way: a chunk length larger than the file
    (UPNG copied up to 4 GB byte by byte) is refused before decoding, and
    image data shorter than the header needs (a damaged width or height)
    is refused before UPNG unfilters billions of missing pixels (our copy
    of `UPNG.decode._decompress` with that check). Side effect: small
    interlaced PNGs, which UPNG's too-small output buffer cut short or
    broke, now decode correctly. From the code review: inflating stops at
    the size the header needs (16 MiB for metadata chunks), so a deflate
    bomb cannot run the tab out of memory - bytes past that are ignored, as
    UPNG's fixed buffer did; a header that gives no valid size is refused.
  - **A2:** `read_image_file` catches decoder exceptions and passes them to
    its callback, so a broken BMP, PNG or TIFF ends in "Paint cannot open
    this file" (and the palette fallback runs). An exception thrown by the
    callback itself is rethrown, not reported twice.
  - **A3:** CSP gains `form-action 'none'; frame-src 'none'`, checked by
    the CSP test.
  - **A4:** `app/THIRD-PARTY-NOTICES.txt` has one section per library in
    `app/lib/` (name, version, files, source, license) with the license
    text verbatim from the library's npm package, including the modules
    bundled in AnyPalette.js and pako's zlib notice (~38 KB; verbatim
    beats a shorter paraphrase for a legal text). It ships in `app/`, About
    links to it ("Libraries"), `NOTICE` and the README point to it. Saved
    with a UTF-8 BOM, so browsers show the two non-ASCII notices right
    even when the server sends no charset.
  - The malformed-file fuzz test (`tests/fuzz.spec.js`) must pass after A1
    and A2.
- Date: 2026-12-11.

## D-031 Two UI families: Win98 (classic themes) and Win11 ("Just" themes)
- Context: planning v1.5 (SPEC 12). It listed "Win7/11 shortcuts"
  (Ctrl+PgUp/PgDn zoom steps, Ctrl+R ruler, F11 full screen) and a Crop
  command, but upstream JS Paint is a faithful Windows 98 Paint replica,
  where these keys mean something else (Ctrl+PgUp/PgDn = 100% / 400%,
  Ctrl+R = Flip/Rotate) and there is no Crop. The v2.0 "New" UI is
  modeled on the 2021 Windows 11 Paint.
- Options: switch the existing themes to Win7/11 behavior in v1.5; keep
  Win98 behavior everywhere; tie the behavior to the UI family.
- Decision (owner): **the behavior follows the UI family.**
  - The four upstream themes (Classic Light/Dark, Modern Light/Dark) keep
    **Windows 98 Paint** look, behavior and shortcuts 1:1, as JS Paint
    does. No Win7/11 shortcut changes there.
  - The v2.0 UI is renamed from "New" to **"Just Light" and "Just Dark"**
    and replicates **Windows 11 Paint** (2021 redesign, no AI or cloud
    features) 1:1 in layout, look, behavior and shortcuts: smooth zoom
    like Windows 11 Paint with the zoom slider, Crop (Ctrl+Shift+X),
    Ctrl+PgUp/PgDn zoom steps, rulers (Ctrl+R), F11 full screen and the
    rest of its UI. Still no Microsoft assets: own or Fluent UI System
    Icons (MIT), system fonts (D-016 notes stand).
  - Because it changes layout and behavior, "Just" is a UI mode, not only
    a stylesheet; its architecture, the Windows 11 Paint feature inventory
    (reference: the owner's Windows 11 VM) and its byte/RAM cost are part
    of the v2.0 plan.
- Amends D-008 (the v2 default is "Just", not "New") and D-016 (v2.0 name).
- Date: 2026-12-11.

## D-032 v1.5 scope after D-031
- Context: with Win7/11 behavior moved to the "Just" UI (D-031), v1.5 is
  small fixes and polish for the Win98 family.
- Decision (owner):
  - Fix the two upstream bugs from SPEC 12 (View Bitmap from the keyboard
    closes at once; Image > Attributes accepts 0).
  - In an installed app window Chromium reserves no shortcuts
    (`BrowserCommandController::IsReservedCommandOrKey`: "In Apps mode, no
    keys are reserved"), so Ctrl+W, Ctrl+R, Ctrl+N, Ctrl+PgUp/PgDn reach
    the page. The menus show the real Win98 shortcuts there instead of the
    browser-tab fallbacks (Ctrl+Alt+W...). Behavior stays Win98.
  - F11 stays View > Fullscreen (browser full screen).
  - No ruler and no Crop in the Win98 family (they belong to "Just").
  - **Theme "System"** in View > Themes: follows the system light/dark
    setting, switching Modern Light <-> Modern Dark (in v2: Just Light <->
    Just Dark). Default for anyone who never chose a theme; a theme chosen
    by hand stays.
  - Project News stays a placeholder until publishing; v1.5 gets a
    CHANGELOG entry only.
  - Open: Ctrl+wheel zoom in the Win98 family; Ctrl+V with plain text
    (the owner checks Windows 11 Paint in a VM).
- Date: 2026-12-11.
- Amendment (2026-12-11, owner): both open items resolved.
  - **Ctrl+wheel zooms at the cursor in the Win98 family too**, like
    upstream's Alt+wheel. Windows 98 had no Ctrl+wheel; without it the
    browser zooms the whole page (menus included) on Ctrl+wheel and
    touchpad pinch. JS Paint already improves the Win98 workflow this way.
  - **Ctrl+V with plain text: dropped.** Windows 11 Paint does nothing
    (checked in a VM); Windows 98 shows "The information on the Clipboard
    can't be inserted into Paint.", which the Win98 family keeps. The
    "Just" UI does nothing, as Windows 11 Paint.
- Note (2026-12-11, implementation): "real Win98 shortcuts in an app window"
  covers every label upstream showed only in Electron: also Alt+F4 (Exit),
  Ctrl+T (Tool Box) and Ctrl+Shift+N (Clear Image). The keys already worked;
  only the labels change. App window = `display-mode: standalone`.

## D-033 Optimization pass scope (version 1.6.0)
- Context: the Optimization pass (D-026, D-029) starts after v1.5.0.
  Rule: a change lands only if a measurement shows a gain or it makes the
  code simpler; behavior stays the same. One item = one commit.
- Decision (owner, 2026-12-11):
  - Baseline first: `scripts/measure-runtime.mjs` gains a warm start (from
    the Service Worker cache) and a drawing benchmark (brush strokes,
    fill, undo/redo, in ms).
  - Dev-only type declarations (`src/globals.d.ts`,
    `lib/os-gui/os-gui.d.ts`) move out of `app/` (to `types/`); a script
    checks that every file in `app/` is referenced (orphans).
  - Libraries: **jQuery 3.4.1 -> 3.8.0** (same API, XSS fixes
    CVE-2020-11022/11023). jQuery 4.x rejected: breaking changes, os-gui
    targets 3.x, no user gain. pako to the latest with the same UMD API;
    UPNG, UTIF, bmp, FileSaver, libtess, font-detective updated only for
    real fixes (UPNG keeps the A1 patch, D-030).
  - **Dev tooling updated too** (owner: update dependencies when it does
    not hurt behavior or stability - security and speed). TypeScript,
    ESLint and friends move to the newest versions that keep typecheck and
    lint meaningful; a version that needs a rewrite of JSDoc or rules is
    held back and noted here.
  - Lazy loading of rarely used libraries (anypalette, UTIF, bmp,
    font-detective, FileSaver) on first use; they stay in the precache, so
    offline works. Lands only if the measurement shows a gain.
  - `willReadFrequently` only where the benchmark shows a gain.
  - Dead code: `is_electron_app` branches (always false since R10) and
    code traced as unused (D-012).
  - Assets: `audio/chord.wav` -> Opus (lossy, sounds the same, ~-87 KB);
    PNGs recompressed losslessly with `oxipng` (installed by the owner).
  - Version after the pass: **1.6.0**.
- Date: 2026-12-11.
- Note (2026-12-11, library review): **pako 2.2.0, not 3.x** - 3.0 is a
  breaking release (`onEnd` no longer sets `err`/`msg`, which the A1 PNG
  inflate guard reads; the changelog says nothing about the UMD build).
  **UPNG.js and UTIF.js stay as they are**: their current GitHub sources
  (no releases, no changelog) moved UPNG's internals into a closure, so our
  A1 overrides (`UPNG.inflateRaw`, `UPNG.decode._decompress`) would stop
  working without an error, and UTIF now inflates with its own inflater
  (the kind that froze the tab in UPNG) and deflate-compresses saved TIFFs
  (a behavior change); it also grows by 34 KB. FileSaver.js (only a Node
  guard differs from 2.0.5), libtess.js (only JS Paint's wrapper differs),
  bmp.js and Font Detective (adapted or unmaintained) have nothing to take.
- Note (2026-12-11, dev tooling): TypeScript 5.4.3 -> 7.0.2, ESLint and
  @eslint/js 9.4.0 -> 10, @stylistic 2.1.0 -> 6.1.0, globals 15 -> 17,
  Playwright 1.65 -> 1.66, @types/jquery 3.5.34 (matches jQuery 3.x).
  TypeScript 6+ defaults to strict mode and loads no `@types` by itself:
  `jsconfig.json` sets `strict: false` and names the type packages, so the
  checks match upstream; `moduleResolution` "node" was removed, now
  "bundler". TS 7 found two wrong JSDoc signatures (fixed, types only).
  ESLint 10's `no-useless-assignment` found four dead assignments (removed;
  one ran on every row of a flood fill). @stylistic 6 deprecates four
  bracket/spacing rules in favor of `list-style`, which covers far more
  (call and parameter lists); the old rules still work and stay until a
  major version drops them.
- Note (2026-12-11, owner, after the profiling of items 3a/3b): window drag
  lag stays as it is - the code takes 0.17 ms per move; the delay is the
  input-to-screen pipeline, and pointer prediction is not worth its
  complexity. Lazy loading (item 3) is done after D-034.
- Note (2026-12-11, item 3 done): UTIF.js, bmp.js, anypalette, FileSaver.js
  and font-detective.js load on first use through `load_script()`
  (`src/helpers.js`); they stay in the precache. The writable palette
  formats are a static table in `file-format-data.js`, checked against
  `AnyPalette.formats` by a test. Measured (2 alternating rounds, busy
  machine, so times only as a direction): JS heap after load 3694 -> 3374
  KiB (-320, both rounds), renderer PSS -2.4..-3.3 MiB, cold and warm start
  faster in both rounds. `app/` +3.7 KB. A library that cannot be loaded
  (no SW cache and no server) shows "Internal application error" naming the
  file, never "Paint cannot open this file" (code review); a dedicated
  message would need new UI strings for a case that needs the app's own
  files to be unreachable.
- Note (2026-12-11, item 4 rejected): `willReadFrequently` gives no
  measurable gain. Three variants run alternately, two rounds (no flag /
  flag on every canvas from `make_canvas` / main canvas only): brush
  strokes, fills, undo/redo at 683x384 and 1920x1080, and strokes and
  fills on a 3840x2160 PNG. Differences between variants (0-10 %, no
  steady direction) are smaller than between rounds (~20 %). On big
  images the cost of a full read is Brave's farbling (D-035), which a
  CPU-backed canvas does not remove. Measured on battery power; the
  comparison is relative. No code change.
- Correction (2026-12-12, code review of the item 4 note): the note above
  misstates its own data. With the flag, brush strokes were faster in both
  rounds (683x384 -6/-11 %, 1920x1080 -7/-2 %), 1920x1080 fills -2/-1 %,
  683x384 fills and undo/redo -20..-27 % in round 2 (no gain in round 1);
  only 4K showed no pattern. The method was also flawed: the no-flag
  variant always ran first in each round, so part of the gap may come from
  the order. Item 4 is open again for the owner: the result is uncertain,
  not "no gain". A fair rerun rotates the order, on AC power.
- Note (2026-12-12, item 4 rerun, final): rejected. Rerun on AC power
  (EPP `performance`) with variants built from the current `app/` (no flag /
  flag on every canvas / main canvas only, the flag checked with
  `getContextAttributes()`), 6 rounds covering every order of the three
  variants once. Medians over the rounds differ by at most 1.5 %, and per
  round the faster variant changes from round to round (faster in 1-5 of 6
  rounds); the larger 10-30 % gaps are single rounds, in both directions.
  The earlier gain came from the run order. No code change.
- Note (2026-12-12, item 5, dead code): found by V8 coverage of the whole
  test suite (`COVERAGE=1 npm test`, `scripts/coverage-report.mjs`) crossed
  with a static search for names nothing references; coverage alone is only
  a list of candidates (most never-run functions are real features without
  a test). Removed: every `is_electron_app` branch, `initial_system_file_handle`
  (set only by upstream's Electron app), Electron's `file.path` (a plain
  File now clears the handle with `null`, same as before for the checks),
  `get_url_param`, the empty `switch_to_polychrome_palette`,
  `monochrome_palette_as_colors`, `image_data_match` with the two
  commented-out safety checks that called it, and the then-unused
  `use_loose_canvas_changes` option. TypeScript `--noUnusedLocals
  --noUnusedParameters` finds nothing more.
- Note (2026-12-12, item 6, assets): `audio/chord.wav` (97 KB) is now
  `audio/chord.opus` (16 KB; libopus 96 kb/s VBR, metadata dropped; 64 kb/s
  would save 6 KB more, not worth any audible risk). 63 PNGs recompressed
  with `oxipng -o max --strip safe`: 169 KB -> 108 KB. "Lossless" is not
  enough: oxipng's `safe` drops `gAMA`/`cHRM`/`iCCP`, which Brave applies,
  and five 32x32 icons rendered one level off; those five keep their color
  chunks (`--keep gAMA,cHRM,iCCP,sRGB,cICP`; that variant in turn changes
  the Airbrush cursor, so each file takes the variant that renders the
  same). Checked: every PNG drawn in Brave on about:blank (no farbling)
  before and after - zero differing pixels. The PWA icon test counts alpha
  levels in decoded pixels, as oxipng stores some icons as RGBA.
- Note (2026-12-12, owner, item 5): the code behind upstream's two
  always-false flags stays: `enable_fs_access_api` (save through the system
  file dialog, Ctrl+S over the opened file - a likely base for v2.0, whose
  Windows 11 Paint saves over the file) and
  `enable_palette_loading_from_indexed_images` (~0.6 KB). Removing both
  would save ~8-9 KB only. The helpers only that path would use
  (`formats_unique_per_file_extension`, `get_format_from_extension`, the
  commented-out `image_format_categories`) stay with it.
- Note (2026-12-22, owner's request for another pass; the rule above):
  - **SVG sprites: 452 -> 178 KB** (`app/` -11 %), lossless: `svgo` 4 run
    per file with only the steps that left the picture the same at 1x, 2x
    and 4x (at most 2 of 255 off; path and number rounding did not pass and
    is off). Most of it was Inkscape's editor data. One-time, no new
    dependency.
  - `images/dark/options-transparency.*` were unused copies of the ones in
    `classic/`; `npm run orphans` missed them (same file name) and now
    checks the folder too.
  - **Zoom: 14 -> 6 page layouts per step.** The canvas handles read and
    wrote styles in turn, one by one; the Just preview read the layout
    twice. The helper layer (a canvas as big as the view) is gone while the
    Just preview shows everything itself. With the CPU slowed down 4x
    (the owner's 2nd generation i7 laptop is the target for animations):
    82 instead of 72 of 84 frames in the zoom animation below 100 %.
  - Dead: two file format helpers and the news marquee's CSS.
  - **Open, needs a plan:** undo history keeps a full copy of the picture
    per step on the GPU: 50 strokes on 3072x2048 take 1.7 GB of system
    memory, which the PSS of the browser's processes does not show.

## D-034 Fast PNG open and autosave in IndexedDB
- Context: the owner opens big PNGs (3072x2048 RGB, 6.8 MB) with "Open
  with"; it takes 3-5 s. Profile: 694 ms until shown (UPNG + pako decode
  ~400 ms on the main thread, the undo snapshot `getImageData` 255 ms),
  then the autosave blocks 470 ms (`toDataURL` 371 ms) and ends in
  "Storage Error": a PNG data URL of that size does not fit in
  localStorage (~5 MB per origin), so big images get no backup at all.
- Options: (a) keep UPNG, move it to a Worker (new file, same work);
  (b) decode PNGs natively; (c) for autosave: keep localStorage (no backup
  for big images), or IndexedDB with Blobs (async, quota is a share of the
  disk).
- Decision (owner, 2026-12-11): (b) + IndexedDB.
  - **PNG decoded natively**: `createImageBitmap(blob,
    { colorSpaceConversion: "none" })`, off the main thread. JS only walks
    the chunks (the A1 length check it already did) and reads IHDR, PLTE
    and tRNS for the palette and Black-and-white detection. Measured in
    Brave (`captures/opt/png-native-vs-upng.mjs`): pixels identical to
    UPNG for 34 files - gray, palette, RGB, gray+alpha, RGBA, 1-16 bits,
    interlaced, tRNS, gAMA, cHRM, iCCP. `colorSpaceConversion: "none"` is
    required: the default applies gAMA/iCCP and changes up to 99 levels.
    If the native decoder fails (e.g. a damaged IDAT that UPNG still
    opens), the old UPNG path runs, so every file opens as before. UPNG
    stays for saving (better compression) and as that fallback.
  - **Autosave in IndexedDB**: database `justpaint`, store `autosaves`,
    same keys as before (`image#<session id>`), value = PNG Blob from
    `canvas.toBlob` (async; no data URL string). Saves run one at a time;
    a change during a save triggers one more save after it. Legacy
    `image#` entries in localStorage are moved to IndexedDB once, when
    the database opens, and then removed from localStorage. Manage Storage
    lists and removes IndexedDB entries (thumbnails as blob: URLs,
    revoked when the dialog closes). A quota error shows the same
    "Storage Error" dialog. Settings stay in localStorage.
  - Known trade-off: the save is async, so closing the tab within the
    ~100 ms debounce plus the encode can lose the last stroke - as it
    could before with the debounce alone.
- Date: 2026-12-11.
- Amendment (2026-12-11, owner QA Q31): no migration of old autosaves.
  The app is not published yet and nobody updates from a build that kept
  images in localStorage; the deploy is a new origin anyway (the old Lite's
  images are exported by hand, PROGRESS "Po v1" 7). The one-time move from
  localStorage is removed; old `image#` keys are ignored (on the dev server
  they can be deleted in DevTools).

## D-035 No pixel readback when opening; Brave farbling notice; newest autosaves first
- Context: opening a 3840x2160 PNG still showed after ~350 ms, then the app
  froze twice (~260 and ~190 ms). Almost all of it is four full-canvas
  readbacks: `has_any_transparency`, the undo snapshot "Open", the blank
  check before the autosave and the autosave's `toBlob`. Each costs ~105 ms
  in Brave on the app's origin and ~18 ms on `about:blank`: Brave's
  fingerprinting protection ("farbling") post-processes every readback.
  It also changes the pixels: +-1 in ~0.6 % of pixels per readback
  (measured on a `toBlob` PNG; the owner's Brave: 239 of 10000 pixels of a
  gray square), so autosaves, File > Save and undo add noise to the image.
  Canva-like apps never read the pixels back. Separately (owner QA Q30),
  Manage Storage lists autosaves by random session id and opens scrolled to
  the bottom, so a new image is hard to find.
- Options: leave the readbacks and only tell the owner to allow
  fingerprinting for the app's site; remove the readbacks that opening a
  file does not need; keep undo history as canvases instead of ImageData
  (no readback per stroke either, but a large refactor of history).
- Decision (owner, 2026-12-11):
  - **(A)** Transparency from the file header when the format says it
    is opaque (PNG gray/RGB/palette without tRNS, JPEG); other files are
    still checked pixel by pixel.
  - **(B)** The "Open" history state of a natively decoded PNG keeps the
    `ImageBitmap` itself instead of `getImageData` (undo draws it back:
    exact pixels, no farbling noise).
  - **(C)** While the current history state is the one a PNG was opened
    into (or restored from an autosave), the autosave stores that PNG file
    as is: no blank check, no `toBlob`. If the file cannot be read any
    more, it falls back to `toBlob` (after the blank check). No visible
    side effect: a restored file's palette and Black-and-white mode are
    not applied, as before (`enable_palette_loading_from_indexed_images`
    is off in upstream).
  - **(D)** A notice when the browser alters canvas readbacks: checked
    once at start on a small gray canvas; it explains the noise and how to
    allow fingerprinting for the site in Brave. Buttons: OK (shown again
    at the next launch while the problem persists) and "Don't show again".
  - **(E)** Manage Storage lists the newest autosave first and opens at the
    top. The stored value becomes `{ image: Blob, saved: <ms> }`; the
    database goes to version 2, which drops the version 1 store (no
    migration, D-034 Amendment; only the dev server had any).
  - Not now: strokes on big images still read the canvas back three times
    (undo snapshot, blank check, `toBlob`). History as canvases is a
    separate decision.
- Date: 2026-12-11.
- Amendment (2026-12-13, owner, after Q44): the "Not now" above is done.
  Q44: a 248 px brush on a 3000x2000 picture lags on fast strokes. The
  stroke frames are fine (median 16.7 ms); the lag is the readbacks after
  each stroke: the undo snapshot `getImageData` (~225 ms in Brave) when
  the mouse is released, and 100 ms later the autosave's blank check
  (~75 ms) and `toBlob`, which land in the next stroke. Measured (50
  strokes 150 ms apart, Brave with GPU, UHD 620): 100 long tasks, 19 s
  frozen in all; JS heap 1195 MB, renderer PSS 1334 MB.
  Decision (owner, both UI families):
  - **History states keep a canvas copy** of the picture (`drawImage`, a
    copy on the GPU) instead of `ImageData`: no readback, no farbling
    noise on undo. Only Undo/Redo and the History window read the states.
  - **The autosave waits until drawing stops**: it runs once no pointer is
    down and nothing changed for a moment, and at once when the app is
    hidden or closed (`visibilitychange`), so a change is not lost.

## D-036 v2.0 "Just" UI: reference, scope, architecture
- Context: the owner started v2.0 (D-029, D-031). The reference VM runs
  the current Windows 11 Paint (Windows 11 26H2), not the 2021 redesign:
  size and opacity sliders left of the canvas, Layers, Copilot. Windows 11
  Paint also has drawing features the engine lacks (brush types, ~23
  shapes, outline/fill styles, opacity, layers).
- Options: reference = 2021 redesign or the current app; new drawing
  features in v2.0 or later; where the UI families switch; rebuild or
  restyle the dialogs Windows 11 Paint does not have.
- Decision (owner):
  - **Reference: the current Windows 11 Paint in the owner's VM**
    (Windows 11 26H2), without AI, cloud and account features (Copilot,
    image generation, background removal, sign-in, Share). The Paint app
    version is recorded in `docs/JUST-INVENTORY.md`.
  - **v2.0 = the Windows 11 Paint UI and behavior (D-031) on the existing
    engine.** Drawing features the engine lacks (new brush types, new
    shapes, outline/fill styles, opacity, Layers) are a later milestone:
    "v2.1" in SPEC 12 (Layers: v3).
  - **Their buttons still exist in v2.0, as dummies**: same place and look
    as in Windows 11 Paint, a "Coming soon!" tooltip (on hover and on
    click/tap, for touch), no action. This is an explicit exception to the
    "no dead menu items" check; `docs/JUST-INVENTORY.md` lists every dummy
    and a test checks that each one does nothing but show the tooltip.
    Features that will never come (AI, cloud, account, wallpaper, scanner)
    are not shown at all.
  - **Switching families:** in Just, Settings (gear) has "App theme:
    Light / Dark / Use system setting", as Windows 11 Paint, plus a
    "Classic interface" section with the four Win98-family themes. In the
    Win98 family, View > Themes gains "Just Light" and "Just Dark". The
    switch is live, without a reload.
  - **Dialogs Windows 11 Paint does not have** (Manage Storage, History,
    About, Project News, our notices) keep their function; in Just they
    are only restyled in Fluent style.
  - **Architecture:** the UI family is app state (`theme.js`). `app.js`
    builds the Win98 chrome only for the Win98 family; the engine (canvas,
    tools, history, files, autosave) is shared. Just code lives in
    `app/src/just/` and loads with `import()` only when a Just theme is
    on (preloaded from `<head>` when it is the saved choice). The other
    family's chrome is built on the first switch, then only hidden.
    Shortcuts follow the family (D-031). Reuse over duplication: the
    `os-gui` MenuBar with its own menu definition, `functions.js` actions.
  - **Icons:** Fluent UI System Icons (MIT) via the npm dev-dependency
    `@fluentui/svg-icons` (repo-local install, owner OK); a dev script
    copies the chosen icons into one sprite in `app/`; the license goes to
    `THIRD-PARTY-NOTICES.txt`. System fonts only.
  - **Budgets:** `app/` at most +400 KB; Win98 family cold start, JS heap
    and PSS unchanged within noise (Just code never loads there); Just
    cold start at most +15 % and JS heap at most +1 MiB over the Win98
    family, measured with `scripts/measure-runtime.mjs`.
  - **Stages:** A inventory -> B UI/engine seam (Win98 unchanged) -> C Just
    chrome -> D Windows 11 behavior (zoom slider, Fit, Crop, rulers, F11,
    dialogs) -> E tool options, text toolbar, colors, restyled dialogs ->
    F Just as default, metrics, code review, 2.0.0.
- Date: 2026-12-12.
- Note (2026-12-12, stage B): the Win98 chrome moved unchanged from `app.js`
  to `src/win98-chrome.js`; the engine signals it with the events
  "selected-tools-changed" and "palette-changed" instead of calling
  `$toolbox` / `$colorbox`. The pointer position and selection size fields
  are shared: each chrome shows them in its status bar. A hidden chrome
  gets the `ui-family-hidden` class (View > Tool Box etc. keep their own
  state) and its menu bar drops its Alt key listener. Until stage F the
  Just themes appear only with the dev flag `localStorage["jspaint dev
  just"] = "true"`; a saved Just theme without the flag falls back to
  System.
- Note (2026-12-12, stage C): the Just chrome lives in `src/just/`
  (`just.js` layout, sliders, status bar, Settings; `just-toolbar.js`;
  `just-menus.js` on the os-gui MenuBar; `just-ui.js` icons, buttons,
  tooltips, flyouts) and `styles/themes/just.css` (tokens in
  `just-light.css` / `just-dark.css`, which still import the Modern themes
  for the dialogs until stage E). Icons: `scripts/gen-just-icons.mjs` ->
  `images/just/icons.svg` (42 Fluent icons, 16 KB); the 23 shape glyphs and
  brush strokes are small SVG paths of our own. Choices made in stage C,
  open to the owner's review: Settings > "Use system setting" is a new
  theme choice `just-system` (Just Light / Just Dark by the system
  setting); the Size slider spans 1-50 px for pencil, brushes and eraser
  (hidden for the other tools, as are the Opacity dummy); shape outline and
  fill are shared by the four shape tools, and "No outline" with "No fill"
  is not possible (the other part turns solid); the zoom presets are 10 % to
  1000 % (section 9); File > Recent is disabled, as in Windows 11 Paint with
  no recent files, not a dummy; File > Save as > PNG / JPEG / BMP / GIF open
  the save dialog with that format preselected (`file_save_as` got an
  optional format argument). Disabled until their stage: Crop and Invert
  selection (D), Edit colors (E). Measured (Just Light vs the default
  Win98 theme, `captures/v2/C-*.jsonl`): cold start 427/291 vs 546/361 ms,
  JS heap 3188-3203 vs 3378-3380 KiB, renderer PSS ~135 vs ~156 MB: the
  Just UI is lighter than the Win98 one (no Tool Box sprites, no 98.css).

## D-037 v2.0 stage D: Q39 results, Windows 11 behavior, publishing earlier
- Context: the owner passed Q39 (stage C) on 2026-12-13 with notes, then
  checked open points in the Windows 11 Paint VM (a 100x100 picture, the
  Size slider, a screen recording of menus, flyouts, Settings and zoom in
  git-ignored `captures/reference/just/`).
- Options: anti-aliased brushes and shapes in v2.0 or v2.1; the copyright
  line in Settings > About ("All rights reversed." / "Some rights
  reserved." / "No rights reserved."); publishing now, after stage D,
  after v2.0 or after v3 (D-029).
- Decision (owner):
  - Accepted from stage C: Settings "Use system setting" = theme
    `just-system`; "No outline" with "No fill" is impossible (the other
    part turns solid).
  - **Zoom (Just only; the Win98 family keeps 50-8000 % and its steps):**
    10-1000 % everywhere (presets, field, buttons, Ctrl+wheel, pinch,
    keys); the status bar zoom slider is linear over 10-1000 % (measured
    from the screenshots); the Fit button uses the Fluent `resize_large`
    icon; a picture is fitted to the window on start and on open only when
    it does not fit at 100 % (VM: a 100x100 picture opens at 100 %);
    Ctrl+0 fit, Ctrl+1 100 %, Ctrl+PgUp / Ctrl+PgDn zoom steps.
  - **Smooth zoom:** zoom changes animate (decelerating, about 200 ms per
    step, measured frame by frame from the recording); a series of
    Ctrl+wheel steps retargets the running animation instead of queuing;
    the point under the cursor stays put. Settings gets "Animation
    effects" (on by default unless the system asks for reduced motion);
    off = instant zoom.
  - **Preview without losing pixels:** at 100 % and above, sharp pixels;
    50-100 % the browser's smooth scaling (`image-rendering: auto`); below
    50 % a downscaled preview drawn with `imageSmoothingQuality: "high"`
    (Brave test: `pixelated` drops 1 px lines below 100 %, `auto` drops
    them at 25 %, `drawImage` "high" keeps them at 10 and 25 %). Display
    only: the picture's pixels never change.
  - **Size slider 1-248 px** for pencil, brushes, airbrush and eraser,
    **non-linear** like Windows 11 Paint (VM: the middle of the slider is
    about 80 px, so size = 1 + 247 * t^2 for slider position t in 0-1).
    Dragging it previews the brush size on the canvas, as in the
    recording. Measure painting smoothness at 248 px.
  - Rest of stage D: Windows 11 shortcuts with their letters in tooltips,
    F11 full screen; Crop, Invert selection, the canvas context menu;
    rulers, the grid at every zoom, "Always show / Automatically hide
    toolbar"; Image properties and Resize and skew dialogs; a "What's new"
    (megaphone) button next to the gear, removed from the Settings page.
  - Stage E: Fluent UI animations of menus, flyouts, Settings and hover
    (only `opacity` / `transform`), measured from the same recording; an
    icon review (Fluent MIT icons nearest to Windows 11; no Microsoft
    icons, SPEC v2.0).
  - **Anti-aliased edges** for brushes and shapes: **v2.1**, not v2.0.
  - **Copyright line** in Settings > About ends with **"All rights
    reversed."** (copyleft wordplay; the License Terms link next to it
    opens the GPL text, which is what binds).
  - **Publishing comes right after stage D** (amends D-029), before stages
    E-F. Until stage F the published app opens in the Win98 family; Just
    stays behind its dev flag. The publishing plan (separate OK) covers:
    About in Win98 with the owner's new texts, Donate, Feedback, GitHub,
    Privacy Policy; Settings > About like Windows 11 (copyright line,
    License Terms -> the GPL text, Privacy Policy, Send feedback);
    `PRIVACY.txt`; the GitHub Pages banner; `docs/RELEASE.md`; the repeat
    audit; the git identity (D-021).
  - **Repository: `github.com/WszystkoiNic/JuStPaint`** (free on
    2026-12-13; other small unrelated GitHub repos are named "justpaint").
    If it is taken by the time of publishing: `WszystkoiNic/JSt`, then
    `WszystkoiNic/JSt-JuStPaint`.
  - **Donate:** platform and URL not chosen yet. Until then a placeholder
    that links nowhere (no external request, no dead link), marked TODO.
- Date: 2026-12-13.
- Amendment (2026-12-13, owner, after Q41): the Settings card is
  **"Animations"** (was "Animation effects"), described as "Smooth
  transitions in the app" (was "Smooth zoom"), because the same switch
  will also turn off the stage E UI animations (menus, flyouts, Settings).
  Its storage key became `jspaint just animations` (nothing published
  yet, so no migration). Preview thresholds (D3) count device pixels per
  picture pixel (zoom x `devicePixelRatio`), not the zoom alone: on a 2x
  screen 50 % still gives each picture pixel a whole device pixel, so it
  stays sharp; on a 1x screen the thresholds are the 100 % and 50 % above.
- Amendment (2026-12-13, owner, after Q42): **what is being drawn is
  scaled like what is drawn**, as in Windows 11 Paint (the owner checked
  it there): below 100 % a stroke in progress, a shape being dragged and
  the brush cursor were drawn on the helper layer with nearest neighbor
  (dotted, broken lines) while the finished picture was smooth. Options:
  smooth the helper layer's tool previews separately (the picture and the
  stroke scaled apart), or draw them into the preview with the picture.
  Decision: the preview covers every zoom below 1 device pixel per picture
  pixel (was below 0.5; 0.5-1 used the browser's CSS scaling), drawn with
  `imageSmoothingQuality` "low" (bilinear, like the CSS scaling) from 0.5
  and "high" below; the tool previews of the pencil, brush, airbrush,
  eraser, line, rectangle, ellipse, rounded rectangle, curve and polygon
  are drawn into it (the selection tools keep the helper layer). Only the
  part that changed in a frame is redrawn, on a grid of the filter's block
  size so that parts meet without seams. Measured (pencil stroke, 3072x2048
  picture at 39 %, Brave on an Intel UHD 620): 15 -> 6.7 ms a frame; in
  software rendering 51 -> 7.6 ms; at 100 % (helper layer, both families)
  14.8 -> 6 ms, because the mask tools no longer copy and color their
  whole picture-sized mask in every frame (upstream "@TODO: perf").
  Display only, as before.
- Amendment (2026-12-13, D4 details within the owner's plan above): the
  Size slider has positions 0-1000, size = round(1 + 247 * t^2), so 80 px
  sits at 57 %. Keys on the slider: arrows +-1 px (one position would be
  less than a pixel at the small end), Page Up / Page Down +-10 px, Home
  1 px, End 248 px. The size on the canvas (Microsoft's blog of
  2024-03-13: "preview the selected size on the canvas as you drag the
  slider") is the tool's footprint in its color - the brush's shape for
  the pencil and brushes, a circle for the airbrush, a square in the
  background color for the eraser - in the middle of the view, at the
  zoom, with a thin dark and light edge so it shows on any picture color,
  clipped to the view; shown while the slider is dragged and for 0.8 s
  after a key. Painting at 248 px: the brushes stamp the brush at every
  point of the line instead of drawing its outline pixel by pixel (upstream;
  the same pixels, tested against upstream's way for 7 shapes and sizes),
  and upstream's `get_circumference_points_for_brush` goes (no other user).
  Measured (stroke frame, 1366x768 at 100 %, Brave on an Intel UHD 620):
  248 px brush 17.2 -> 7.3 ms (painting 2.4 -> 0.2 ms; a fast 15 px move
  ~20 -> 2 ms); eraser and airbrush at 248 px ~6 ms. Upstream's "+" and
  "-" keys keep their caps (500 px, the pencil 50 px), but no key moves a
  size the wrong way: "+" leaves a pencil over 50 px as it is, and the
  slider's keys leave a size over 248 px (from "+") above 248.
- Amendment (2026-12-13, owner, after Q43): **printing gives only the
  picture**, as Windows 11 Paint does: Chromium printed its own header and
  footer (date, title, the app's address, page number). They go with
  `@page { margin: 0 }` (Chrome prints them only in the page margin:
  developer.chrome.com/blog/print-margins); the picture keeps a 0.75 in
  margin of its own (Paint's default) and is fitted within it in both
  directions (it was fitted only to the width, so a tall picture was cut).
  Both UI families: MS Paint 98 printed no header either. The user can
  still pick other margins in the print dialog.
- Amendment (2026-12-13, owner OK of the D5 plan): **Windows 11 keys in
  Just** (the Win98 family keeps its keys):
  - F11: Full screen = the picture only (upstream View Bitmap); any key or
    click leaves it, F11 too. View > Full screen shows F11.
  - F12: Save as (the full dialog, as File > Save as > Other format).
  - Ctrl+"+" / Ctrl+"-": the tool's size. Pencil, brushes, airbrush,
    eraser: +-1 px, with the size shown on the canvas as for the slider's
    keys; shapes: the next / previous thickness of 1, 3, 5, 8 px. With a
    selection, as upstream's "+" / "-": the selection doubles / halves.
    Other tools: nothing. The browser's page zoom never runs in Just.
  - Tool letters as Windows 11 Paint's tooltips: P Pencil, B Fill, T Text,
    E Eraser (the tooltips say "Pencil (P)"...). The other tools have none
    (not captured in the VM).
  - Menu labels as in the VM: File > New Ctrl+N (Ctrl+Alt+N in a browser
    tab, D-032), View > Zoom in / Zoom out Ctrl+PageUp / Ctrl+PageDown
    (none in a tab, where the browser takes them), Full screen F11; Exit
    and Save as show none. Labels follow a move between a tab and the app
    window, as in the Win98 family.
  - Upstream keys that mean something else in Windows 11 do nothing in
    Just: Ctrl+I (Invert colors; Windows 11: Ctrl+Shift+I, stage D6) and
    Ctrl+R (Flip/Rotate; Windows 11: Rulers, stage D7). The rest of
    upstream's keys stay.
  - Keys of features still to come arrive with them: Ctrl+Shift+X Crop,
    Ctrl+Shift+I, Shift+F10 (D6); Ctrl+R, Ctrl+G (D7).
  - Note: F12 (and in D6 Ctrl+Shift+I) no longer open DevTools in a
    browser tab while Just is shown; the browser menu still does.
- Amendment (2026-12-14, owner OK of the plan after Q45-Q47; PROGRESS v2.0
  4, "Po Q45-Q47"): **a, b, c, e, f, g, h approved; d rejected.**
  - a. The autosave reads the picture in a Worker (`createImageBitmap`
    snapshot, blank check and PNG encoding off the main thread); without a
    Worker, the old way.
  - b. The mask tools keep their stroke mask between strokes and commit only
    the part drawn on; the memory goes after ~10 s idle and on New/Open.
  - c. The stroke preview equals the result in both UI families
    (translucent colors, the eraser on a transparent picture, the airbrush):
    no rainbow.
  - d. **Rejected (owner):** strokes past the picture's edge, as in Canva.
    No speed gain, it looks makeshift, and Windows 11 Paint clips strokes to
    the picture.
  - e. Later, own plan: history as patches of the stroke's rectangle.
  - f. All 8 canvas handles in Just (left/top grow or crop on that side,
    the content stays at the opposite edge; outline and size while
    dragging; one undo step). Win98 family unchanged.
  - g. Shape thickness: Ctrl+"+" above 8 px goes up 1 px at a time, to
    50 px (VM). In the VM the Size list keeps showing 8 px whatever the
    real thickness. Display: see the owner's answer in the next amendment
    (asked: the list showing the real value vs. the Size slider for shapes).
  - h. D6: Crop (button, context menu, Ctrl+Shift+X; with a selection
    only), Invert selection (the whole picture minus the old selection; new
    engine piece), the canvas context menu as in the VM screenshot
    (`captures/reference/just/context-menu.png`): Cut, Copy, Paste | Copy
    visible layers (dummy), Crop, Select all, Invert selection, Delete |
    Rotate >, Flip >, Resize Ctrl+W (until D8: upstream Stretch/Skew),
    Invert colour Ctrl+Shift+I; without Remove background and Generative
    erase. Shown on a right click with a selection tool, and by Shift+F10
    and the Menu key; a right click with a drawing tool draws with color 2
    (owner, VM). Crop of a free-form selection: the VM screenshot
    (`crop-freeform.png`) shows the selection's box and its mini-bar, not a
    result, and upstream has no Crop. Assumed (as classic MS Paint): the
    picture becomes the selection's box, and outside the shape it gets the
    background color (transparency on a transparent picture); the owner
    checks it in the VM during QA. The new size is not the default for new
    pictures (unlike the handles).
- Amendment (2026-12-14, owner, QA Q49-Q55): Q50, Q51, Q53, Q54, Q55
  passed; notes:
  - **Shape thickness gets the Size slider** (owner; replaces the item with
    the real value that g added to the Size list: it was buggy and a
    50 px cap matched nothing else). Line, curve, rectangle, polygon,
    ellipse and rounded rectangle show the Size slider, 1-248 px, as the
    pencil and brushes (same scale, keys and size preview; the preview is
    a circle). The Size list stays 1, 3, 5, 8 px, a size off the list
    checks no item. Ctrl+"+" past 8 px goes on 1 px at a time to 248.
    For one cap everywhere in Just, upstream's "+" / "-" keys stop at
    248 px for every tool there (were 500, the pencil 50); the Win98
    family keeps upstream's caps. Better than Windows 11 Paint's UX
    (owner), where the list keeps showing 8 px.
  - **Crop of a free-form selection:** outside the shape the picture is
    **white**, whatever color 2 is (owner, VM). On a transparent picture
    (no such thing in Windows 11): transparent (assumed, as the eraser).
  - **The free-form selection shows its shape:** a dashed outline along
    the drawn path inside the dashed box, as in the VM
    (`crop-freeform.png`); ours showed only the box, so the selection
    was barely visible at any zoom (`freeform-selection.png`). It follows
    moves, resizing, flips and quarter turns; free rotation and skew
    leave only the box. Invert selection keeps only the frame around the
    picture (owner: as the VM, Q54).
  - **The canvas context menu gets icons**, as Windows 11 Paint's
    (owner): Fluent MIT icons nearest to the VM's, from the same set as
    the toolbar.
  - Bug (owner): a selection, then a reload, lost the selected part with
    no undo step (the autosave stored the canvas with the selection cut
    out). Fixed: the autosave stores the picture as shown.
  - Q49: a pencil from ~150 px still lagged on fast moves. Fixed: one rect
    per row instead of a stamp per point (same pixels).
- Amendment (2026-12-15, owner, QA Q56-Q60 and the OK of the D7 plan):
  Q53, Q56-Q60 passed; notes:
  - **The sliders lie over the canvas area** (owner bug: showing them
    with the tool moved the whole picture aside, and their strip had a
    background of its own). As Windows 11 Paint
    (`size-slider-win11.png`): the cards float over the picture, take no
    room, and showing or hiding them moves neither the picture nor its
    scroll; only the cards take clicks, drawing goes on around them.
  - **Upstream's "+" / "-" keep upstream's 500 px cap** in Just too
    (replaces "248 for every tool" of the amendment after Q49-Q55; the
    pencil goes to 500 as well in Just, as its slider reaches past
    upstream's 50). The Size slider stays 1-248 px, Ctrl+"+" stops at
    248 px (its end). Win98 family: upstream's caps (the pencil 50).
  - **D7 (plan OK):** View > Rulers (Ctrl+R), View > Gridlines (Ctrl+G),
    View > Always show toolbar / Automatically hide toolbar; all three
    remembered per browser (localStorage), as Windows 11 Paint remembers
    them (owner, VM). Measured in the VM screenshots
    (`captures/reference/just/grid*.png`, `toolbar-hidden.png`):
    - Rulers: top and left, ~18 px, picture pixels, 0 at the picture's
      edge, negative before it; a label every 1, 2 or 5 x 10^n pixels,
      the smallest step at least 80 screen px apart (21.5 %: 500, 50 %:
      200, 100 %: 100, 200 %: 50, 400 %: 20, 800 %: 10); 10 divisions
      per label; left labels read bottom to top. The rulers take room
      next to the canvas area (they are a frame, not an overlay).
    - Gridlines at every zoom, 1 px, dashed 2 px gray #808080 / 2 px
      half as strong; cell in picture px by zoom: 1 px from 400 % (the
      pixel grid), otherwise the smallest of 5, 10, 20, 100 (then x10)
      that is at least 10 screen px (21.5 %: 100, 50 %: 20, 100 %: 10,
      200 %: 5). Drawn over the picture only; display only. Upstream's
      grid (Win98 family, >= 400 %) never shows in Just.
    - Automatically hide toolbar: the toolbar goes away (the canvas area
      grows into its place) and a "Show toolbar" button appears in the
      menu row after Undo/Redo; it shows the toolbar over the canvas
      (nothing moves) until a click outside the toolbar or its popups.
      The chevron at the toolbar's right switches the mode (replaces the
      stage C collapse to a thin strip). No animation until stage E.
- Amendment (2026-12-17, owner, QA Q61-Q64): Q61-Q64 passed; notes:
  - **The click that hides the shown toolbar also acts** (owner, VM): in
    Automatically hide toolbar mode the first click on the picture after
    picking a tool draws (or selects) and hides the toolbar at once
    (replaces "the click does nothing else" of D7). The hide animation
    comes with the other UI animations in stage E.
  - **Show toolbar / Hide toolbar button**, as Windows 11 Paint
    (`captures/reference/hide-toolbar.png`): with the toolbar hidden an eye
    and "Show toolbar", with it shown over the canvas a crossed-out eye
    (Fluent `eye_off`) and "Hide toolbar". **No chevron** at the
    toolbar's right (owner): the mode is switched in the View menu only.
  - **View menu (Just):** Always show toolbar / Automatically hide toolbar
    show a check mark at the active one, as the other items there (no
    radio dot). **Zoom goes from the View menu** (owner: the current
    Windows 11 Paint has none; older screenshot `4-view-menu.png` still
    shows it); the zoom keys (Ctrl+0, Ctrl+1, Ctrl+PageUp/PageDown, Ctrl+
    wheel) and the status bar's zoom controls stay. Win98 family unchanged.
  - **The installed app's title bar follows the Just theme**: the page's
    `theme-color` is the theme's window color (Just Light #f3f3f3, Just
    Dark #202020, following "Use system setting"), so the title bar
    blends with the menu row as in Windows 11. The Win98 family keeps
    upstream's #000080.
  - **What's new (D9, now):** a megaphone button (Fluent `megaphone`,
    tooltip "What's new") left of the gear in the menu row
    (`2-mainwindow-L.png`); the button goes from Settings > About.
    Windows 11's account button between them has no counterpart (no
    accounts).
  - Pending a plan (owner's requests, not decided yet): the Fill tool's
    Tolerance slider 0-100 %, default 0 % (`fill-slider.png`); Windows 11
    style cursors for the tools in Just (photos `cursor-*.jpg`). Reference
    for stage E's Edit colours: `captures/reference/just/color-picker.png`.
- Amendment (2026-12-17, owner, Q65 and the OK of the plan for the Fill
  tolerance, cursors and D8): Q65 passed; notes:
  - **Zoom is back in the View menu** (owner: their mistake; the current
    Windows 11 Paint has it, `4-view-menu.png`). As there: first item,
    with a magnifier icon, no divider after it; submenu 100% (Ctrl+0),
    Zoom in (Ctrl+PageUp), Zoom out (Ctrl+PageDown), Fit to window
    (Ctrl+1). Replaces "Zoom goes from the View menu" above. (In a browser
    tab Ctrl+PageUp/PageDown switch tabs: no label there, D-032.)
  - **Fill tolerance** (plan P1): a slider card of its own for the Fill
    tool, 0-100 %, 0 % at start, kept for the session as the sizes
    (`fill-slider.png`). Windows 11's match, measured in the VM on a gray
    ramp and a one-channel ramp (`fill-tolerance-test.png`, results
    `captures/reference/fill-{0,10,25,40,50,75,100}.png`): a pixel is
    filled when its RGBA distance from the clicked color is at most
    tolerance x 5.1 (100 % = 510, transparent black to opaque white);
    all 14 cut-offs fit, and 100 % fills the whole picture. 0 % stays
    upstream's match (each channel within 1, Brave farbling). Only the
    contiguous fill: Shift+Fill (upstream's Replace Color, no Windows 11
    counterpart) and Edit colours keep the exact match. The Win98 family
    always fills at 0 %.
  - **Cursors** (plan P2), from the VM photos (`cursor-*.jpg`,
    `brush-100px.jpg`, `cursor-line.jpg`): pencil, fill, color picker and
    magnifier as small outline icons like the toolbar's; Text an I-beam;
    selections and shapes a thin crosshair with a small hollow circle at
    the center. Brushes and the eraser: the stamp preview in its color
    (as today) with a small dotted crosshair at the center instead of
    the system cursor.
  - **D8 Image Properties:** Windows 11 has neither "Black and white" nor
    "Transparent"; upstream has both. Black and white goes (owner); the
    Transparent choice stays as an addition, since without it Just cannot
    make a transparent canvas (owner OK). For a never-saved picture "Last
    saved" and "Size on disk" read "Not Available"; Resolution "96 DPI"
    (`image-properties-unsaved.png`). Built (plan P3), as the VM's
    windows, on upstream's engine, in both Just themes:
    - Image Properties (Ctrl+E, File > Image properties): File Attributes,
      Units (Inches, Centimeters - US spelling as the rest of our UI -,
      Pixels; 96 px per inch, as its "96 DPI"; upstream used 72), Image
      size (Width, Height, Default), then our Transparency (Transparent /
      Opaque). Last Saved / Size on disk: an opened file's modification
      time and size, or the time and size of our last save in this
      session; otherwise (new, restored from the autosave) Not Available.
    - Resize and Skew (toolbar, canvas menu Resize): Percentage / Pixels,
      Horizontal and Vertical with a lock keeping the proportions (on at
      start), Skew in degrees; on the selection if any, as upstream.
    - Native modal `<dialog>` windows; a wrong value is refused with the
      browser's bubble (an app message box cannot show above a modal
      dialog). No Ctrl+W (the browser closes the tab or window). The
      Win98 family keeps upstream's Attributes and Stretch/Skew.
  - **Settings > About: the "About JuStPaint" button becomes "Send
    feedback"**, as in Windows 11, opening the GitHub issues page. Done in
    the publishing session (the repository's URL is not known yet).
- Amendment (2026-12-22, owner's bug report with screenshots
  `captures/reference/just/text-bug*.png`): **selecting and typing never
  change how the picture looks.** While a box was dragged (Select, Text)
  the helper layer drew the whole picture unsmoothed over the preview, and
  a floating selection or a text box stayed unsmoothed until committed, so
  the picture jumped. Not a regression of the text bar: v1.7.0 measures
  the same (17-26 % of the pixels at 21 %). It also happened above 100 %
  at zooms that are not a whole number of device pixels per picture pixel
  (130 %, 150 %; every zoom on a scaled screen). Options: smooth the helper
  layer too (another pixel grid: still a jump); align the helper layer
  (more geometry, only nearly equal); or **one renderer (chosen):** the
  Just preview now shows every such zoom and draws the selection and the
  text box together with the picture. The dragged box and the free-form
  path become a one-pixel dashed line that no longer fades or loses its
  horizontal parts below 100 %. At whole numbers (100 %, 200 %...) and in
  the Win98 family nothing changes.

## D-038 Publishing: repository, identity, history, About texts, version
- Context: v2.0 stage D passed QA (Q66-Q68, 2026-12-18); D-037 moves
  publishing here. Open points: the git identity (D-021), which files go
  public, the version, the About texts, who pushes.
- Options: identity - keep the `localhost` placeholder, or the GitHub
  noreply address with the history rewritten; files - everything scrubbed,
  or the development notes kept local; version - 1.7.0 or 2.0.0.
- Decision (owner, 2026-12-19):
  - **Identity:** `WiN <89423482+WszystkoiNic@users.noreply.github.com>`
    for the whole history (rewritten with `git filter-repo`, dates kept,
    tags moved; a `git bundle` of the old history stays in git-ignored
    `captures/`). Replaces D-021's placeholder.
  - **Public files:** the app, tests, scripts, dev tooling configs,
    `README.md`, `CHANGELOG.md`, `LICENSE`, `NOTICE`, `docs/decisions.md`.
    The development notes (project rules, PROGRESS, AUDIT) leave the
    repository and its whole history and stay local only. Personal setup
    details (the old Lite's port and service, host and sync names) are
    scrubbed from every file and message in the history. AUDIT is
    replaced by a short "Security and privacy" section in the README.
  - **No AI attribution:** commit messages lose their co-author and
    session trailers and any mention of the assistant; new commits carry
    none. The README says in one honest line that the project was made
    with an AI coding assistant.
  - **Version 1.7.0.** The published app opens in the Win98 family; Just
    stays behind its dev flag until stage F, which makes Just the default
    and ships 2.0.0 (D-031, D-036).
  - **About (Win98 family), the owner's texts (given 2026-12-13):**
    - tagline: "**JSt** - [JS Paint](https://github.com/1j01/jspaint)
      without the Pain. Just Paint!";
    - "Offline JS Paint fork by WiN" becomes "Made by WiN";
    - links: Donate, Feedback (GitHub issues), GitHub Page (the
      repository), Privacy Policy;
    - last line: "HUGE and special thanks to [Isaiah
      Odhner](https://isaiahodhner.io/) for his amazing work on JS Paint!"
      (replaces "Based on JS Paint by Isaiah Odhner"; the MIT License and
      Libraries links stay, D-003).
  - **Settings > About (Just):** "© 2026 WiN - Wszystko i Nic. All rights
    reversed." (D-037), License Terms -> the GPL text, Privacy Policy,
    "Send feedback" -> GitHub issues.
  - **Donate:** "Donate - coming soon" as plain text, no link; the menu
    item comes back with a real URL.
  - **Privacy Policy:** `app/PRIVACY.txt` (local file, offline), incl. the
    update check that shows GitHub the IP address on GitHub Pages.
  - **Push:** creating the repository, pushing and changing its visibility
    only on the owner's explicit OK for that step. The repository is
    created **private** first; it goes public after the owner's check.
  - **GitHub Pages:** a workflow that uploads only `app/`, run on `v*`
    tags, so users get new versions only with releases.
- Date: 2026-12-19.
- Amendment (2026-12-19, owner): `docs/SPEC.md`, `docs/QA.md` and
  `docs/JUST-INVENTORY.md` also go public (scrubbed like the rest) -
  `decisions.md` links to them in many places, and without them the public
  log would be full of dead references. The README's one AI line names the
  tool, so a history search for its name finds only that line. Search hits
  inside upstream files (digits in SVG paths and library data, an Interlingua
  word in a pdf.js locale) are not personal data and stay untouched.
- Amendment 2 (2026-12-19, owner): the hosting device model and the reverse
  proxy product are generalized in every file and message of the history
  ("home server", "a reverse proxy", no certificate type), and D-021 no
  longer spells out the old placeholder address.
- Amendment 3 (2026-12-19, owner, after QA Q20/Q69):
  - Settings > About (Just): the copyright sign becomes the copyleft sign
    U+1F12F ("\u{1F12F} 2026 WiN - Wszystko i Nic. All rights reversed.") -
    it matches "All rights reversed" and, unlike the copyright sign, claims
    nothing legal. The copyright lines in LICENSE, NOTICE and the source
    files stay as they are: those are the legal notices.
  - Settings > About (Just): a "Donate" button left of "Send feedback". It
    is a dummy (D-036: "Donate - Coming soon!" on hover and click) until
    the owner picks a platform.
  - About (Win98 family): one empty line above the thanks, and the thanks
    break after "Isaiah Odhner", so the window is about as wide as
    upstream's About instead of one long line wide.
- Amendment 4 (2026-12-20, owner): history rewrite 3. A README draft line
  in `docs: README for the public project page (D-040)` and the commits
  after it carried the owner's nickname. `git filter-repo --replace-text`
  with one exact literal rule turned that line into `[TODO]`; nothing else
  changed (messages, authors, dates, paths, tags). Byte sequences that only
  look like the word inside upstream data (pdf.js base64 and source maps, a
  Bubblegum PSD) stay untouched, as in Amendment 1. New hashes (old ->
  new): `5ee5b2b` -> `6d4c843`, `625a00b` -> `52a7e1d`, `e56581e` ->
  `1a82683`, `8ebc272` -> `68a2b89`, `2c49dcf` -> `ec329d3`. The owner's
  README edit made in the browser on GitHub (`72ca2bd`, the tagline starts
  with "JSt - ") is recreated on top as `0620203`, with the same message,
  date and change and the WiN noreply identity as author and committer;
  the local commits after it were moved onto it (`627b7d0` -> `05f6b65`,
  `2f74975` -> `7c90d65`, `1932e24` -> `8e1d1b4`, `e6183f4` -> `ac7f326`,
  dates kept). The tagged commits (v1.0.0, v1.5.0, v1.6.0) are older and
  kept their hashes, so the tags and releases stay as they are.
  After the force-push GitHub still served the old commits by their hashes,
  so the private repository was deleted and created again (2026-12-21,
  owner's consent; no issues, pull requests, forks or stars): same name,
  description, topics and settings, `main`, the three tags pushed one at a
  time (no workflow run) and the three releases with the same notes. The
  old hashes now answer "No commit found".
  A `git bundle` of the old history and the full commit map stay in
  git-ignored `captures/`. New commits, files and texts never use the
  nickname; a note for the owner is written as `[TODO]`.
- Amendment 5 (2026-12-24, owner): the About window's title is **"About JuStPaint"**, as the
  heading in Just's Settings already says, in both interfaces (it is one window). The Windows 98
  menu item stays "About Paint", as D-025 left it.
- Amendment 6 (2026-12-28, owner): the README gets "Why I made this" and "About me", from the owner's own words. "About me" says
  openly that Claude Code writes the code and that the ideas, the design, the decisions and the testing are the owner's: a second
  place beside "Built with". Commits and pull requests still carry no attribution. What runs on the home server stays unnamed (Amendment 2).
- Amendment 7 (2026-12-31, owner): README: no Roadmap; "What JuStPaint will never do" (tracking, accounts, AI credits), with the limits apart in "Good to
  know"; hosting it yourself is one command under a heading of its own; emoji in Features, as in the release notes; more rows in "Compared with", only what
  could be checked (Remove background is free in Windows 11 Paint, too, and the table says so); iOS is "untested". "About me": the old laptop as his benchmark, why open source
  by the example of JS Paint; donations are in a section of their own, "Support".

## D-039 Keys in windows, Settings and text fields
- Context: owner's bug report (2026-12-20): in the Just UI, Ctrl+"+" and
  Ctrl+"-" changed the brush size, with its preview on the canvas, while
  Settings was open. Upstream's own TODO in `app.js` ("return if ... focus
  in dialog window") was never done: Ctrl+Z, Delete, Ctrl+A, "+" and "-"
  acted on the picture from About, History, Manage Storage, Attributes,
  Stretch and Skew and message boxes too, in both UI families.
- Options: stop the keys in every window's own listener, or one check in
  the app's key handler.
- Decision: one check at the top of the key handler in `app.js`. The app's
  keys (picture, tools, menus' shortcuts, Just's zoom and tool keys) do
  nothing while the focus is in a text field (input, textarea, select), in
  a window other than a tool window, or while the Just Settings page or a
  native modal dialog is open. Tool windows (Tool Box, Color Box, Fonts,
  Thumbnail) are part of painting, so the keys still work there, and with a
  window open but the focus on the picture. The keys still do not reach
  the browser there, as when the app handled them: every Ctrl+key is
  blocked (page zoom, Ctrl+O/S, Ctrl+R reload, Ctrl+E/L address bar)
  except the ones that edit text (A, C, V, X, Z, Y in a field) or copy it,
  Ctrl+P, and in a browser tab its reserved Ctrl+N/T/W; F1 too, and in the
  Just family F11 and F12. Escape closes Just Settings from anywhere.
  Ctrl+Shift+Y (History) no longer fires from a text field. Just's native
  dialogs block page zoom too. (Code review 2026-12-20 found the first
  version let F1, F11, F12, Ctrl+R/E/L and Escape through.)
- Date: 2026-12-20.

## D-040 The public project page: README, About, releases
- Context: before the repository goes public (D-038) the owner wants its
  page complete: description, topics, README, releases of the old tags.
- Decision (owner, 2026-12-20):
  - **Description:** "JuStPaint — JS Paint without the Pain. The
    definitive Paint experience for every OS, with 1:1 workflow and a
    refreshed UI. Lightweight, open source, and available as an offline
    PWA. No telemetry. No Copilot." ("No telemetry", not "No spyware": a
    claim we can prove.) Topics: paint, mspaint, ms-paint, jspaint,
    drawing, drawing-app, image-editor, pixel-art, pwa,
    progressive-web-app, offline-first, privacy, no-telemetry, vanilla-js,
    javascript, linux, android, windows-11, gpl3, raster-graphics.
  - **README** written for the Just UI, honestly: a warning at the top
    that Just is a work in progress and the app starts in the Win98 UI;
    how to turn Just on (DevTools Console, desktop only - Android cannot);
    Just screenshots marked "preview". The warning goes when Just is done.
  - **Numbers only measured.** The size in the README is the Service
    Worker precache (what the device stores): 2.4 MB. The download size
    comes after a measurement on the live GitHub Pages copy; memory, CPU
    and start time after the owner's measurements in a Windows 11 VM
    (`docs/MEASURE.md`). Until then the comparison table has only rows we
    can check or link (telemetry and network, accounts, AI, layers,
    license) - no empty cells; the size row joins when all three apps are
    measured. Nothing about Windows 11 Paint without a linked source; the
    CVE-2026-83844 note quotes NVD and MSRC only.
  - Layers: "Planned (v3)". Badges: static shields.io images.
  - **Screenshots:** made by a Playwright script from the app page alone,
    with a demo picture drawn by the script; small files in `docs/images`.
  - **Releases of v1.0.0, v1.5.0, v1.6.0:** each tag pushed alone (never
    `--tags`; no tagged commit contains the Pages workflow, checked); notes
    from CHANGELOG.md, the first line the real release date (GitHub shows
    the creation date); none marked Latest. 1.7.0 after the owner's QA.
  - The repository stays private until the whole page is finished.
- Date: 2026-12-20.
- Amendment 1 (2026-12-21, owner): README rebuilt after a look at other
  projects' pages (easyeffects, Seca, PhotoCraft). The page leads with
  what a visitor gets: the Win98 UI screenshot on top (Classic Light, or
  Classic Dark when GitHub is dark), a link that opens the app, a row of
  section links; Just moves from the top warning to its own "Just
  (preview)" section, with one note line at the top. Badges link to their
  sections. New sections: the only official address (a modified copy on
  another site is not this project), "What JuStPaint does not do" (the
  limits in one place), FAQ (where pictures are, backup, uninstall,
  iPhone), Roadmap (SPEC 12 in short). The measurement table moves to
  Performance; the version history folds into `<details>`. Nothing in
  `app/` changes. The repository description stays as decided above.

## D-041 Publishing deferred; code first; a release for every version
- Context: Q71 passed (2026-12-21) and the six local commits went to the
  private repository. The rest of publishing (the "Why I made this"
  text, the README and About polish, the VM measurements of JuStPaint,
  JS Paint and Windows 11 Paint, the download size on Pages, going
  public) would hold back new code for days.
- Options: finish the page first (D-040), or go back to code and leave
  publishing for later.
- Decision (owner, 2026-12-21):
  - **Publishing waits** until the end or until the owner says so. Until
    then the repository stays private; D-038 and D-040 still say how it
    is done when it is done.
  - **The owner edits the README and the About box himself**, on GitHub
    or locally, without asking. Before touching `README.md` the assistant
    first pulls (`git pull --ff-only`), so web edits are never overwritten.
  - **Versions go in order** (1.7.0, then the next ones up to 2.0.0, 2.1,
    ...), and **every version gets a release**: the RELEASE.md steps, a
    tag and a GitHub release, each push and tag on the owner's OK for that
    release. The CHANGELOG no longer ties 1.7.0 to the first public
    version.
- Date: 2026-12-21.
- Amendment 1 (2026-12-21, owner): **releases while private** - the
  Pages workflow skips its jobs in a private repository (GitHub Free has
  no Pages there, so a tag would only give a failed run); tags and GitHub
  releases go out as usual, and Pages starts by itself once the
  repository is public. **Versions mean something:** a minor version only
  for a change users can see; v2.0 stages E and F (Just, still behind
  its dev flag until F) ship together as 2.0.0, with no 1.8.0 in between
  unless something visible lands first. Numbering after 2.0.0 is decided
  then. The 1.7.0 CHANGELOG entry and its Project News entry no longer
  call it the first public version.
- Amendment 2 (2026-12-22, owner): **finished and tested work is pushed to
  `main` without asking, as long as the repository is private**: it shows
  the steady work and is a backup. Tags, releases and making it public still
  need an OK each. GitHub release notes have two parts: the version's Project
  News first, then the details with links to the commits, as JS Paint's
  releases (`RELEASE.md`).
- Amendment 3 (2026-12-22, owner): **how a release looks.** On top a picture:
  the owner's logo open in the app and About with the version next to it, the
  same view for every version (light and dark, as GitHub is), then badges.
  The title gets a short, nice name; 1.0.0 the full one, "JS Paint without
  the Pain. Just Paint!". No internal numbers (D-xxx) in the notes. The
  pictures are files of the release, not of the repository. All five releases
  were redone that way (`scripts/release-shot.mjs`, `RELEASE.md`).
- Amendment (2026-12-31, owner): **published.** The repository is public and Pages serves v3.3.0. Before it the whole history, the messages, the releases and the
  pictures were searched for personal details: none. From now on every push needs the owner's OK.
  The live copy was tried on an iPhone, in the browser, the same day: it works, so iOS is no longer "untested" in the README (the Home Screen app
  has not been tried).

## D-042 Project News: every release, an indicator until seen
- Context: preparing 1.7.0, Project News held one entry, "First version",
  written when 1.7.0 was to be the first public version (D-038). The
  owner: the first version is 1.0.0, News should list every release, and
  the indicator should show the current version after every update; Just
  should mark its megaphone with a dot like Windows 11 Paint.
- Options: indicator for 15 days after the release date (upstream) or
  until seen; for new users too, or only after an update.
- Decision (owner, 2026-12-21):
  - **News lists every release**, newest first, each with its version,
    date and a short text for users: 1.7.0, 1.6.0, 1.5.0, and 1.0.0
    "First version" (the old entry's text moves there). Old tags keep
    their News as it was.
  - **The indicator shows until seen**, with no time limit, for new users
    and after every update. Win98: "NEW" with "Version X.Y.Z" in the
    status bar. Just: a dot on the megaphone, in the accent color. Opening
    News in any way (indicator, megaphone, menu) marks the latest version
    seen and clears both. "Seen" stores the version, not the date (1.0.0
    and 1.5.0 share a date); the key stays "jspaint latest news seen".
  - The indicator text comes from the newest entry's `data-version`, so a
    release no longer edits `win98-chrome.js`.
- Date: 2026-12-21.

## D-043 Project News: short, complete, upstream style
- Context: after 1.7.0 the owner found the News entries too long (1.0.0
  read as a wall of text) and too plain next to upstream JS Paint, whose
  entries open each point with a bold phrase and often an emoji.
- Options: keep plain bullets; upstream style.
- Decision (owner, 2026-12-21): every entry lists **all** user-visible
  changes of its version (new things, improvements, fixes), each as one
  short bullet that opens with an emoji and a **bold** lead phrase, as
  upstream. Condensed: no history, no internals, related fixes merged
  into one "Fixes" bullet. The heading stays "Version X.Y.Z" and larger
  than the text. 1.0.0 says what it changed against JS Paint 1.1.0
  (57 MB to 2.4 MB, what was removed and kept, offline, private).
  Emoji are system font glyphs: nothing is fetched. The rewritten
  entries ship with the next release; tags keep their text.
- Date: 2026-12-21.

## D-044 v2.0 stage E: plan, text bar, custom colors that persist
- Context: the owner approved the stage E plan (2026-12-21): E1 text bar,
  E2 Edit colours, E3 Fluent dialogs (Just drops `modern.css`), E4
  animations, E5 icon review, E6 tool option gaps; review, measurements
  and QA at the end, QA per sub-stage. Two questions were open.
- Options: Strikethrough and alignment as dummies (inventory) or real;
  custom colors for the session (Windows 11 Paint, Win98, upstream) or
  kept across sessions.
- Decision (owner, 2026-12-21):
  - **Strikethrough and left/center/right alignment are real**: the
    engine draws text with CSS, so they are `text-decoration` and
    `text-align`. New fields of the text font: `strikethrough`, `align`.
  - **Custom colors are kept across sessions** in the Just UI, in
    `localStorage` ("jspaint just custom colors"): Windows 11 Paint
    forgets them when closed; the owner missed that as a child. An
    improvement to mention in the README. The Win98 family keeps
    Windows 98 behavior (D-031).
  - Assumptions, open to the owner's QA: the text bar shows while a text
    box exists, as in the screenshots (`6-text-tool*`); **Background
    fill** is the Just UI's own setting, off at first as in Windows 11,
    and independent of Transparent selection (upstream uses one
    setting for both); Ctrl+B, Ctrl+I and Ctrl+U work in the text box.
    Strikethrough, alignment and Background fill apply only while the
    Just UI is on: the Win98 family draws text as upstream, with its
    Fonts window.
- Date: 2026-12-21.
- Amendment 1 (2026-12-21, owner's QA Q73 in the Windows 11 VM): the
  text bar **shows as soon as the Text tool is picked** (its options then
  set the next text box) and stays while a text box is open; another tool
  hides it. **Sizes as Windows 11 Paint's list** (`fonts1-3.png`): 8-28,
  36, 48, 72, 96, 128, 172, 256; a typed size stays within 8-256 (the
  limit for typed sizes in Windows 11 is not known; the list's ends are
  the assumption). The Win98 Fonts window keeps its 8-72. A press on the
  bar never takes the focus or the caret from the text box (the owner had
  to click back into the text; not reproduced in tests, fixed by keeping
  the press on the bar from both). Enter in the font or size field no
  longer types a new line into the text. Per-character styles (B/I/U/S,
  font, size, color on the selection, as Windows 11 Paint) need a new text
  engine: planned separately (owner's request 2026-12-21), not part of
  this amendment.
- Amendment 2 (2026-12-22, owner's QA Q74 passed, more VM checks):
  - Typed text sizes: Windows 11 Paint takes **5-1638** (owner tried them
    in the VM); the list stays 8-256.
  - **E2 Edit colors** (`7-edit-colours.png`, `just/color-picker.png`): a
    window of the Just UI's own (native `<dialog>`, as D8's), not upstream's
    Win98 window restyled: another layout, and HSV where Win98 has HSL.
    Spectrum (hue x saturation), preview, value slider, hex, RGB / HSV
    fields, 48 basic colors, 24 custom colors with "+". OK sets the active
    color (Color 1 or 2) and puts it in the toolbar's third row.
  - Basic colors: read from the screenshot, which is in the VM's Display
    P3-like color profile (its red is `EB3324`); converted back, 45 of 48
    are the classic Windows ones in another order, and three were changed
    by Microsoft (`993A36`, `FE9749`, `610261`, within 2 per channel).
  - Assumptions, open to the owner's QA: a color the toolbar shows already
    is not added to the third row again; when a row or grid is full, new
    colors replace the oldest place by place; "+" keeps the color even if
    the window is then canceled (as in Windows 98). Two lists are stored
    (toolbar row, window), in the one key of the decision above.

## D-045 Text styles per selection in the Just UI (stage E7)
- Context: Windows 11 Paint styles the selected characters; upstream and
  E1 style the whole text box. The owner approved doing it in the Just UI
  only (2026-12-21), in 2.0.0 or v2.1, and left the architecture open to a
  better idea. Checked in the VM: Ctrl+Z takes back every single step (a
  letter typed, a letter deleted, a color change); formatted text pasted
  from Notepad keeps its formatting and font.
- Options: A - `contenteditable` with our own style runs; B - our own
  editor drawn on the canvas (caret, selection, wrapping, IME: 40-60 KB);
  C - `contenteditable` with `document.execCommand`.
- Decision: **A, reduced**: the browser does the typing, caret, selection
  and IME; styles are applied by our code to a plain list of runs (text +
  style) read from the editor and written back as flat `<span>`s; undo is
  a stack of those lists. C was the first proposal; the VM checks removed
  its two advantages: the browser's undo groups typing into one step, so
  our own is needed anyway, and pasted formatting must be cleaned into the
  same runs anyway. A also drops C's `fontSize 7` workaround and a
  deprecated API. Rendering stays the SVG `foreignObject` of E1 (measured:
  pixel for pixel the same as the editor).
- Changing to a Win98 theme with a styled box open: it becomes plain text
  in the style at the caret (or of the selection's start): Windows 98 has
  one style per box (owner: "flatten, with the current styles").
- Order: after E2-E6. Limit: about 20 KB, loaded only with the Text tool
  in Just; over that it moves to v2.1 and 2.0.0 ships styles per box.
- Date: 2026-12-22.
- Amendment 1 (2026-12-22, owner's answers; the plan of E7):
  - **Undo: every letter is a step of its own.** Measured in Brave: the
    browser's own Ctrl+Z takes back all of "abcd ef" at once, in a
    `textarea` and in `contenteditable`, also with 400 ms between the
    letters. So the box keeps its own steps (the list of runs and the caret
    after each `input` event; a composed letter, e.g. from a dead key, is one
    step) and handles Ctrl+Z and Ctrl+Y itself. After the text is on the
    picture, undo is the picture's, as now.
  - **Pasting keeps formatting and font, as Windows 11 Paint**, through a
    whitelist and nothing else: text, line breaks, bold, italic, underline,
    strikethrough, font family, size (5-1638) and color. The clipboard's
    HTML is parsed into an inert document (`DOMParser`), read into runs and
    dropped: no element, attribute, class, image, link or style rule of it
    ever reaches the page, so nothing can load and nothing can leave the
    origin. Tests: `<img src>`, `url()`, `@import`, `<script>`, event
    handlers, SVG in the clipboard -> plain runs, no request (the network
    guard) and no CSP report. Without HTML in the clipboard: plain text in
    the style at the caret. Dragged text likewise.
  - **Sizes 5-1638** also per selection; the list 8-256.
  - **Changing to a Win98 theme puts the box on the picture as it looks**
    (replaces "becomes plain text" above): nothing the user sees changes,
    and undo takes it back.
  - **Engine seam:** `OnCanvasTextBox` gets an editor to work with (value,
    size, node to render); the `textarea` stays the default and the only one
    in the Win98 UI. A box made before the module has loaded (undo right
    after a start) starts as a `textarea` and is upgraded in place.
    History states of a box keep its runs (`textbox_runs`).
  - Also needed: `app.js` treats `contenteditable` as a text field (Delete
    and the arrows must not reach the picture); the selection survives a
    click in the palette; line height per line for mixed sizes.
  - **Commits:** 1. the seam, nothing changes; 2. bold, italic, underline,
    strikethrough, their state at the caret, typing on, letter by letter
    undo, the pixel test (editor = picture); 3. font and size; 4. color 1;
    5. pasting; 6. history, theme change; 7. review, measurement.
  - **Tests** (`tests/just-text.spec.js`): styles on a selection and mixed
    in one box; typing on after a change; the bar's state while the caret
    moves; undo and redo step by step across letters, deletions and styles;
    pasting (above); wrapping, several lines, a resized box; the pixel test
    at 100 %; Win98 has no `contenteditable`; the module loads only with the
    Text tool in Just.
- Amendment 2 (2026-12-22, building it): how A works in detail.
  - **The browser proposes, our code writes.** Every edit is taken from its
    `beforeinput` event (what, and which part of the text), done to the list of runs,
    and the page is drawn from that list: the browser never changes the editor
    itself, so nothing has to be cleaned up afterwards. Only composed text (dead
    keys, phone keyboards) is written by the browser and read back as a difference.
    Not `contenteditable="plaintext-only"`: measured in Brave, there it does not
    tell which letters a key is about to delete (`getTargetRanges()` is empty).
  - **Style of new text:** as the letter before it in the line; over a selection, as
    its first letter; a style set with nothing selected is for what is typed next.
  - A color picked in the toolbar colors the selection. Color 1 does not change by
    itself when the caret moves into text of another color (assumption, open to QA).
  - Pasted HTML is parsed into a `<template>`, not with `DOMParser`: that one still
    acts on `<base>`, and our CSP reported it.
  - Pasted fonts that are not installed: the font at the caret. Pasted colors lose
    their transparency.
  - Alignment is of the whole box, as before, and an undo step; Background fill is
    not. With a box open, the Undo and Redo buttons act on its text first.
  - **Size:** 26 KB of source for the two files (8.8 KB compressed), a little over
    the limit above; more than a quarter of it is comments. Kept in 2.0.0.
  - Found in the code review (9, all fixed with tests): a `<font>` without a size
    made text 7 pt; Undo and alignment while a word is being composed; a drop from
    another program after a move inside the box; underline of the caret leaking into
    pasted text; table cells with paragraphs; pasted fonts before the list of fonts
    is complete; the focus lost to a folded Colors group; a click into the text
    with a new size still in its field.
- Amendment 3 (2026-12-22, owner's answers from the VM; Q95 passed): Color 1 does not
  follow the caret, alignment moves all lines, one more Ctrl+Z leaves the empty box:
  all as built. **The caret has the color of what is typed next**; ours was always
  black (upstream's `caret-color`). Changed in Just.
- Amendment 4 (2026-12-23, owner): **the text has the color that is selected, Color 1 or
  Color 2**, as in Windows 11 Paint; ours was always Color 1. Selecting the other one
  counts as picking a color: it colors the selected text, or what is typed next, and
  the caret. A right click in the palette sets the color that is not selected, so it
  leaves the text alone. **Background fill takes the other color** (was: always Color
  2), else text in Color 2 would be invisible on it; but while letters in the box have
  that color it stays as it is, or they would vanish (code review): assumption, open
  to QA. The Win98 UI stays: text in the foreground color, on the background color.
  - Looked for the same mistake elsewhere (owner): none. The Color picker and Edit
    colors set the selected color. Pencil, brushes, shapes and Fill go by the mouse
    button (left Color 1, right Color 2), the eraser and the empty part of a bigger
    canvas by Color 2, as in Windows; which color is selected does not matter there.
    Open to QA: the left button with Color 2 selected.
- Amendment 5 (2026-12-23, owner; Q100 passed): "the selected color does not matter
  there" was wrong: see D-064. Background fill keeps the other color until one answer
  is clear (D-064, "Open").

## D-046 Documents: short and current
- Context: owner's request (2026-12-22): review every Markdown file; they
  had grown too long (QA 61 KB, PROGRESS 80 KB, README 21 KB, SPEC 11 KB)
  and partly out of date (SPEC still named the 2021 redesign as the
  reference and Modern Dark as the default theme).
- Decision:
  - Each fact lives in one file; the others link to it.
  - **QA.md** holds only what the owner still has to check: "Open", and a
    release run of 23 steps for what tests cannot see. The earlier
    scenarios (Q1-Q74) are in git (`git show 2594c76:docs/QA.md`).
  - **SPEC.md** describes the product as it is and what comes next; the
    finished milestones (v1 scope, v1.5, optimization) go. Sections are
    renumbered.
  - **README** loses repetitions and the version history (CHANGELOG.md);
    every section of D-040 stays.
  - **PROGRESS.md** keeps the current stage; finished phases and the audit
    move to `archive/`, local like PROGRESS itself (D-038).
  - **This log is not shortened:** it is the only record of why, and it is
    searched, not read.
- Date: 2026-12-22.

## D-047 Undo history keeps only what changed
- Context: every history state held a copy of the whole picture. Measured
  on 3072x2048 with a real GPU: 50 strokes take 1.7 GB of system memory (GPU
  buffers, not visible in the processes' PSS); JS Paint 1.1.0 holds the same
  amount in the JS heap. Moving a selection also copied the picture, and
  read the selection's pixels back, at every pointer move. The owner asked
  for the lowest memory use without breaking anything (2026-12-22); the
  target includes a 2nd generation i7 laptop.
- Options: (a) a limit on the number of steps: breaks "undo without limit"
  and Edit > History; (b) old states as PNG in a Worker: slow, and Brave's
  fingerprinting protection adds noise to them (D-035); (c) find what
  changed by comparing pixels: a full readback per step; **(d) the tools say
  what they changed (chosen).**
- Decision: a state is the whole picture, or a rectangle over another state
  (`src/picture-snapshots.js`). Only operations that know their rectangle
  for certain give one: strokes (the rectangle the commit itself is limited
  to), shapes, curves and polygons (their points and thickness), selections,
  text. Everything else (fills, the Image menu, opening a file) stays a whole
  copy, and so does every 100th state in a row and any rectangle over half
  of the picture: restoring stays fast. An operation added later that says
  nothing is safe. A selection's pixels are copied once, until they change.
- Tested by restoring every state of a random session and comparing it with
  a full copy taken at the time.
- Date: 2026-12-22.

## D-048 The start loads and creates only what it uses
- Context: the owner asked for the least memory, disk and start time without
  touching what the app does (2026-12-22), above all in the Just UI. Coverage
  of a start in Just: UPNG.js and pako 7-11 % used, the Win98 chrome's modules
  5-10 %, 98.css 0 %. An `AudioContext` for the message box sound and a WebGL
  context for polygons were created at every start.
- Rule: D-033 (only measured gains). Each measured apart, 7 interleaved
  starts, all of the browser's processes:

  | Without | Memory | |
  |---|---|---|
  | the AudioContext | -26 MB | the browser's audio process does not start |
  | the WebGL context | -2.5 MB | |
  | UPNG.js, pako | -2.7 MB | |
  | the Win98 code (in Just) | -2 MB | |
  | all four | -28 MB | start 365 -> 275 ms |

- Decision: the sound gets a context for as long as it plays; WebGL starts
  with the first polygon, ellipse or brush, and its canvases give their
  memory back 10 s after the last one; UPNG.js with its guards (D-030) moves
  to `src/png-codec.js`, loaded when a PNG is saved or the browser cannot
  open one; the Win98 chrome loads like the Just one, when its family is
  shown (planned for stage F, D-036); 98.css is fetched only by the themes
  that use it. Everything stays in the Service Worker's cache, so it works
  offline as before.
- Date: 2026-12-22.

## D-049 Security audit: files, links, updates
- Context: a code audit (2026-12-22, from a brief the owner supplied): only
  confirmed problems, each with its path through the code. Each was
  reproduced by a test that failed before the fix
  (`tests/hostile-input.spec.js`, `tests/pwa.spec.js`).
- Fixed:
  1. **An SVG with a `<foreignObject>`** (draw.io, Mermaid) pasted into the
     picture made it unreadable: no saving, copying or autosave. SVGs are
     now read from a `data:` URI, which Chromium trusts.
  2. **One failed autosave stopped all later ones** in that window: an
     error in the wrong place left a promise open for ever.
  3. **An update could store files of two versions** when the server still
     handed out an old one. Every file in `sw.js` has its SHA-256 now; a
     mismatch keeps the installed version, and the next launch tries again.
     The Pages workflow refuses a stale `sw.js`. `.gitattributes` keeps the
     bytes of `app/` as they are.
  4. **A malformed link** (`#local:%`) turned the autosave off.
  5. **Files that claim a giant picture** are refused by their header, over
     16384 x 16384 pixels (Chromium's own limit for a canvas).
  6. **A damaged TIFF froze the tab** (one wrong byte: 4 billion values, or
     a directory that points to itself). AUDIT 12.2 had accepted 8 seconds
     of it; now it ends at once.
  7. The README told self-hosters to use port 8000, Python's default:
     whatever ran there later would share the app's storage. It also claimed
     a Brave flag that has no effect here (the File System Access code is
     switched off since upstream).
- Open, for the owner, **before the repository goes public:** all Pages of
  one GitHub account share the origin `wszystkoinic.github.io`, so another
  project there (or a hole in it) could read the autosaves and replace the
  installed app. Either no other Pages site on that account, or a separate
  free GitHub organization or an own domain for JuStPaint. It cannot change
  later: installs and autosaves belong to the address.
- Such an audit is repeated before every release (`RELEASE.md`).
- Date: 2026-12-22.
- Amendment 1 (2026-12-22): nothing to do while the repository is private:
  there are no Pages, so no address and no installs yet, and no repository of
  the owner uses Pages. The choice belongs to the first publication
  (recommended: a free organization; GitHub redirects the old repository
  links, but never the Pages address).
- Amendment 2 (2026-12-22, owner): **the organization now, not at the
  publication.** The owner made `JuStPaint-JSt`; the repository moved there,
  still private and still `JuStPaint` (`gh api .../transfer`). Compared before
  and after: `main`, 5 tags, 5 releases with their pictures, description,
  topics and settings are the same; the transfer started no workflow (the 2
  runs are the skipped ones of the tags 1.7.0 and 1.8.0). The app will live at
  `https://justpaint-jst.github.io/JuStPaint/`, an origin nothing else shares.
  Links in the app, README, tests and documents point there; the author's
  (`github.com/WszystkoiNic`) and the commits' identity stay. Older entries
  here keep the old address, and the versions up to 1.8.0 their links: GitHub
  redirects them.

## D-050 Libraries: small files made from readable sources
- Context: the owner asked for the newest, fastest and smallest libraries
  (2026-12-22). Review of all of them against npm and GitHub: no newer
  version is worth it, none has a known vulnerability (OSV). pako 3
  compresses worse by default (28.5 KB instead of 15.8 KB for a test
  picture); jQuery 4 is bigger than what we now ship; native replacements
  (CompressionStream, Path2D, createImageBitmap for BMP and TIFF) would change
  results or have to be asynchronous where the code is not. What was heavy is
  the files themselves.
- Options: leave them readable in `app/lib/`; or minify, as jQuery, pako and
  libtess always were.
- Decision: `vendor/` holds the readable sources with JS Paint's patches;
  `npm run libs` (`scripts/build-libs.mjs`, esbuild, dev-only) writes
  `app/lib/`; a test compares the two. Not a build step of the app (D-004):
  `app/` is still served as it lies in the repository. Our own code stays
  readable.
  - AnyPalette.js also loses the Node.js polyfills and an XML converter from
    its bundle, which no palette format reaches in a browser: 379 -> 84 KB.
    Checked in Brave: 340 cases (every format written, read, and read
    damaged; `scripts/bench/compare-libs.mjs`) give the same results.
  - CSS files lose only white space and Opera 12's prefix: the browser reads
    the same 152 rules.
  - jQuery 3.8.0 slim: the same version without Ajax and effects, which
    neither we nor OS-GUI use.
- Result: `app/lib/` 897 -> 419 KB, `app/` 2 233 706 -> 1 756 215 B (-21 %).
- Date: 2026-12-22.

## D-051 Measurement scripts for memory, start and frames
- Context: this optimization found its biggest gains where the old script
  did not look: GPU buffers, processes other than the renderer, slow CPUs.
- Decision: `scripts/bench/` (dev-only), each comparing app folders side by
  side and interleaved: `start.mjs` (time, heap, all processes),
  `undo-memory.mjs`, `frames.mjs` (CPU slowed down 4x, layouts per zoom
  step), `film-start.mjs` (every frame painted at a start),
  `start-coverage.mjs` (what a start loads and uses), `compare-libs.mjs`.
  `measure-runtime.mjs` stays for the README's table.
- Date: 2026-12-22.

## D-052 v2.0 stage E3: Windows 11 windows, Just without the Modern theme
- Context: the Just UI imported `modern.css` (and with Just Dark two more
  stylesheets) for the windows it shares with the Win98 UI: message boxes,
  Save As, Custom rotation, Document History, Manage Storage, Project News,
  Thumbnail. They looked like JS Paint's Modern theme inside a Windows 11 UI.
- Options: build each window anew on `just-dialogs.js` (native `<dialog>`);
  or style the engine's windows. D-036 already said: only restyled.
- Decision (stage E3 of the plan in D-044):
  - **Only styled**, in `just.css`; code and behavior stay shared. `msgbox.js`
    gives its windows a class (`message-box`), nothing else changes there.
  - **A message box is a Windows 11 content dialog** (`7-save-changes.png`):
    title in large type, buttons of equal width in a footer, the first one in
    the accent color. No icon and no close button; Escape closes it, as
    before.
  - **Every other window gets a Windows 11 title bar**: 32 px, small title,
    close button red under the pointer.
  - **"Do you want to save your work?"** with Save / Don't save / Cancel in
    Just, the words of Windows 11 Paint; Win98 keeps "Save changes to ...?".
  - The rules of the Modern theme that the Just canvas and menus really use
    (checkerboard, selection frame, menu marks) move to `just.css`. Evidence:
    15 states of the interface, light and dark, compared pixel by pixel with
    1.8.0.
- Open to the owner's QA: no icons in message boxes and the Windows 98 sound
  in Just (answered in D-054); the windows still do not block the picture
  behind them.
- Date: 2026-12-22.

## D-053 A zoom step: change, look once, change
- Context: the owner's laptop in the Power Saver profile (KDE) shows the
  animated zoom of the Just UI with stutter (2026-12-22). Profile, CPU 4 times
  slower: about 12 ms of a 16.7 ms frame went to our own code, half of it to
  page layouts, 7 in every frame; drawing the picture hardly counted, at any
  size. With a text box open its text was rendered anew in every frame.
- Options: a coarser zoom (fewer frames, a blurred picture while it moves);
  the whole zoom as one CSS transform (the scroll bars, rulers, gridlines and
  handles would have to be rebuilt for it); or the same picture with less
  work.
- Decision: the last one, nothing looks different.
  - `set_magnification()` writes the canvas's size and place, looks at the
    layout once, scrolls once, then moves everything that follows the canvas.
  - The canvas is placed for the room as it was last time; only when that
    changed (scroll bars, the window) it is placed again.
  - What does not show the zoom (toolbar, text rendering) waits for the last
    step (`moving`). A text box is only scaled meanwhile.
  - Handle sizes are read once per theme.
  - Found in the code review: next to the picture's right and bottom edge the
    view is scrolled once more, after the handles moved (up to 16 px off
    without animations); an open text box no longer pulls the view back to
    itself in Just (375 px off; both already in 1.8.0). Upstream brings it
    into view at every "resize", meant for the on-screen keyboard: in Just
    now only when the window's size really changes.
- Result (`docs/MEASURE.md` 3.4). Positions of the canvas, handles, selection
  and text box after 240 zoom steps in both interfaces: Win98 the same; Just
  the same, and without animations now exactly as with them.
- Date: 2026-12-22.

## D-055 The picture's own half-size copy below 50 %
- Context: the owner found that in Just a zoom stutters on canvases over about
  3600x3100 px, also at full CPU speed (2026-12-22). Measured: an edge between
  10.0 and 10.5 million pixels, only below 100 %; at 24 million a frame took up
  to 183 ms. To shrink a picture below 50 % smoothly the browser makes
  averaged levels of it, a copy a third bigger than the picture. The two
  together (9.3 bytes per pixel) no longer fit its 96 MB graphics cache, so
  the copy was thrown away and made again in every frame. The same after every
  piece of a stroke, at any size.
- Options: coarser scaling for big pictures (thin lines vanish, D-037);
  redraw less often while zooming (a blurred picture); or keep the first level
  ourselves.
- Decision: the last one. `just-preview.js` keeps the picture at half its size
  (a quarter of the memory; the browser's levels start from there) and
  averages again only what changed, when it is drawn. What lies on the picture
  (a stroke in progress, a selection) goes the same way, so nothing changes
  its look when it is let go.
- Checked: even sizes look the same as before at every zoom (at most 4 of 255
  apart); odd sizes are closer to the exact average than before, because the
  copy is rounded up with its edge repeated (the browser stretched them). Parts
  drawn on their own now match the whole (they were up to 38 of 255 off).
- Result: `docs/MEASURE.md` 3.5. No edge up to 24 million pixels.
- Date: 2026-12-22.

## D-054 v2.0 stage E4: animations and the message sound
- Context: stage E4 of D-044, "only `opacity` and `transform`", for a 2nd
  generation i7. Reference: the owner's recording of Windows 11 Paint
  (`captures/reference/just/animations.webm`), read frame by frame, and WinUI's
  source (MIT) for the exact times and curves; the two agree.
- Decision, what moves in Just:
  - **Menus and lists slide out from under their button:** from half their
    height, cut off at its edge, 250 ms, fast in and a hard brake
    (`cubic-bezier(0, 0, 0, 1)`); near the bottom of the window upwards. They
    **close at once**: the recording shows no fade.
  - **Windows** settle from 105 % in 250 ms and fade in within 83 ms.
  - **Settings:** the page fades in, the choices of "App theme" slide out from
    under their header (333 ms); on the way back the tools fade in (83 ms).
  - **The hidden toolbar** slides out from under the menu row and back.
  - Hover on toolbar buttons fades (83 ms), tooltips 167 ms, the switch slides.
  - All of it is CSS that starts when an element is displayed; Settings >
    "Animations" and the system's reduced motion turn it off (a class on
    `<html>`). A test reads the stylesheet: nothing but `opacity` and
    `transform` may be animated.
- **Message boxes in Just** (owner's answers to D-052): no icons, as Windows
  11; the sound is a new one in the manner of Windows 11, two soft bell notes
  made in code (`just-sound.js`, no file).
- **The Windows 98 sound has no license for us:** `chord.wav`, which JS Paint
  ships and our Opus was made from, says "1998 Microsoft Corporation" inside;
  JS Paint's MIT license cannot cover it. Open for the owner, before the
  repository goes public: replace it in the Win98 UI too (recommended, a sound
  of our own in that manner), and check where the message icons come from.
- Cost: nothing at the start; opening menus on a CPU 6 times slower drops no
  more frames than before.
- Found in the code review: the cut at the button's edge ended with a shorter
  animation, after 100 of 250 ms; windows landed up to 14 px off the middle,
  because the window library (`vendor/os-gui/`) read their place on screen
  while they were still scaled. It reads the place it gave them now.
- Date: 2026-12-22.

## D-056 v2.0 stage E4, second part: things leave, the toolbar glides, Magnifier
- Context: the owner's QA of D-054 (2026-12-22): Q83 and Q84 passed, with
  more to do: animations for the text bar, the sliders, the toolbar while the
  window is resized, and for closing; the Magnifier as in Windows 11 Paint;
  another message sound.
- Decision:
  - **Closing** (WinUI's values): menus and lists fade out in 83 ms, windows
    fade and grow to 105 % (83 / 167 ms), "App theme" goes back under its
    header. The recording showed menus gone at once; the owner prefers this.
    Plain CSS (`transition-behavior: allow-discrete`, `@starting-style`); only
    an element that is taken out of the page waits for its animation.
  - **The text bar** comes out from under the toolbar, **the sliders** from the
    left edge, and go the same way. Not at the start of the app.
  - **The toolbar in a narrower window:** Windows 11 Paint does not animate it at
    all (recording `window-resize-animation.webm`: groups jump within a frame,
    some icons appear late). Ours: the groups glide to their new places, the
    shapes to their new cells, what folds melts into its button. Groups fold
    only when there is no room for them, the shapes lose a column at a time, as
    in Windows 11 (they folded 70-150 px too early).
  - **Magnifier** (owner, in the VM): a click zooms in by 10 percentage points, a
    right click out, smoothly, around the pointer; upstream jumped between 100 %
    and the last zoom. Assumption, open to QA: points (100, 110, 120 %), not a
    tenth of the current zoom.
  - **Message sounds in Just: KDE's Ocean** (`dialog-information`,
    `dialog-error`), Guilherme Marçal Silva, CC-BY-SA-4.0, which may be used
    with GPL-3.0 code; author and license in `THIRD-PARTY-NOTICES.txt`. It
    replaces the notes made in code ("sounds like Vista").
  - **The Win98 UI keeps the Windows 98 sound**, as upstream (owner). That it is
    old or tolerated gives no license (it is not in the public domain); the
    owner knows and accepts that for the Win98 themes.
- Found while testing with animations on: what leaves would still have been
  printed (no transitions in print now). In the code review: Magnifier steps are
  rounded (five from 50 % gave 0.9999999999999999, not 100 %); a wider window
  gives a folded group its controls back before the toolbar is laid out.
- Date: 2026-12-22.
- Amendment 1 (2026-12-22, owner's QA): Q86-Q89 passed.
  - **Magnifier steps** (owner, VM): 100 % and three clicks give 130 %, so
    points, as assumed; **from 200 % a click is 25 points, from 600 % it is 50.**
    Assumption: on the way out the step of the range below applies (225 -> 200 ->
    190 %).
  - The Ocean sounds are the right direction, but the owner keeps looking.
- Amendment 2 (2026-12-22, owner's QA): Q91 passed. Sounds chosen (Q93):
  **`dialog-question` for a message, `dialog-warning-auth` for an error.** The
  canvas menu slid out only the first time: a right click while it is open closes
  and opens it within the 83 ms of its way out, so it never left. Now it leaves at
  once then.
- Amendment 3 (2026-12-22): the Magnifier's steps are replaced by D-061.

## D-057 v2.0 stage E5: icons
- Context: icon review of D-044, next to the owner's screenshots of Windows 11
  Paint. Its toolbar icons are partly colored; File, Edit and View have icons;
  some of ours had another shape (Text a T, Select a box with handles, Rotate a
  circle, canvas size a resize arrow).
- Options: draw our own set; Fluent's "color" icons (none of the tools
  exists in color); or Fluent's regular icons with colored parts.
- Decision:
  - **Fluent UI System Icons (MIT) with colored parts:** the script puts color
    under an outline (pencil, eraser, bucket, eyedropper) or gives a part its
    own fill (flip, resize, layers). No Microsoft artwork from Paint itself.
  - **Color only in the toolbar**, by CSS variables; in lists and menus, and when
    disabled, the same icons are plain, as in Windows 11. Blue is the accent.
  - **Our own drawings** where Fluent has none: "A", the dashed free-form
    shape, Rotate 180°, Select all, Invert selection, Fit to window.
  - Icons in File, Edit and View; thin check marks and submenu arrows; the
    big buttons' icons 24 px; a "+" on Edit colors.
- A test compares the sprite with the code: no icon missing, none unused.
- Date: 2026-12-22.
- Amendment 1 (2026-12-22, owner's QA): menu icons are 1-3 px smaller than in
  Windows 11, and Thumbnail has another icon. Measured in `just/context-menu.png`:
  14-15 px there, 12-13 px here (Fluent leaves a tenth of its box empty on each
  side, Segoe Fluent Icons nothing). **Menu icons are drawn 18 px big instead of
  16.** Thumbnail: a small filled picture over a bigger one; "Copy visible layers",
  which had the same icon, gets Windows 11's (two sheets, the back one filled).

## D-058 Lighter animations
- Context: the owner's QA of D-056 (2026-12-22, `animation-bug.webm`): while the
  window is resized the shapes tangle; and are the animations as light as they
  can be, on all cores, on the GPU, or with WebGPU?
- Measured (`scripts/bench/animation-trace.mjs`, `docs/MEASURE.md` 3.7): menus,
  windows and bars were near the minimum already. The expensive one was the
  toolbar in a window being resized: 23 shapes, each with an animation of its
  own, and styles worked out again for every one of them.
- Decision:
  - **The shapes no longer fly to their new cells; they fade in there, all as one
    element.** That also was the bug: they flew through each other, and
    stretched the gallery, which got a horizontal scroll bar for a moment.
  - **First everything is read, then everything moves** (`glide_on_resize`).
  - **`display` and the like switch after a delay, not during a duration**: a
    duration keeps the page's thread awake in every frame. A small gain.
  - **No WebGPU, no threads of our own for animations:** `opacity` and
    `transform` run in the browser's compositor thread and GPU process already,
    while the page sleeps. WebGPU cannot draw HTML; the interface would have to
    be rewritten as a picture, with more memory and a slower start.
- Open, for the owner: threads would help **work on big pictures** (24 million
  pixels on the development machine: Fill 1.3 s, Invert color 0.6 s, the window
  frozen meanwhile). A separate task, not started.
- Found in the code review: in a window resized in one step (maximize, snap) the
  shapes vanished at once, because a folding group is still there for 83 ms.
- Date: 2026-12-22.

## D-059 v2.0 stage E6: tool options
- Context: stage E6 of D-044. Compared: every list and state of the toolbar with
  the owner's screenshots of Windows 11 Paint.
- Found and changed, all from the screenshots:
  - **Tools were in the wrong order:** Pencil, Fill, Text over Eraser, Color
    picker, Magnifier (ours ran down the columns).
  - **What is picked has an accent border** (tools, shapes), a split button also
    a line over its chevron; in lists a short accent bar on the left. The
    Selection list shows which kind is on.
  - **Outline and Fill lists have previews** (none: a crossed out box; a line, a
    block, the brushes' strokes); lists with previews have no room for icons and
    higher rows.
  - Icons of Outline, Fill, Size and Brushes drawn by us after Windows 11's idea
    (Fluent has none like them); "Manage storage" is a hard drive, as Windows
    11's own Storage (owner: change it). The Line and Polygon glyphs.
- Not visible in screenshots, asked in the VM (`docs/QA.md`, Q92): the sizes at
  the first start and whether they are kept, "No outline" with "No fill", and
  whether a drawn shape stays open to changes (a frame with handles until a click
  elsewhere). The last one would be new in the engine: proposed for v2.1, with
  the new shapes.
- Date: 2026-12-22.
- Amendment 1 (2026-12-22, owner's answers from the VM, Q92 passed):
  - **Shapes start with 5 px**, after every start of Paint again: not kept. Ours
    too, when the app starts in Just (Win98 keeps its 1 px).
  - **"No outline" with "No fill" is allowed**; the shape is then empty. Ours
    draws nothing and adds no Undo step; a polygon being drawn shows its line.
    Changing to a Win98 theme turns the outline on again: it has no such style.
  - **A new shape has a frame with handles:** move, resize, other color, outline,
    size; Escape or Ctrl+Z take it away, a click outside or another tool puts it on
    the picture, and from then on only Undo helps. **v2.1**, with the new shapes.
  - **Color picker:** the tool before it comes back (so did ours). The left button
    sets the color that is selected at the left of the palette, 1 or 2.
    Assumption, open to QA: the right button sets the other one.
- **Fill and Invert color on big pictures get a thread of their own** (owner's OK,
  D-058 "Open"): a separate task, after E7.
- Amendment 2 (2026-12-22, owner's answers from the VM; Q94 passed): **with Color 2
  selected the right button sets Color 1**, and Color 2 stays selected: the other
  one, as assumed. The answer covers the Color picker; it names a click "on the green
  circle", so a right click on a color of the palette does the same now (it did
  nothing). Open to QA.

## D-060 Just: a value that cannot be used
- Context: OK in Image Properties with a height of 0 showed the browser's own bubble
  ("Please enter a positive integer."), nothing like Windows 11 (owner,
  `bug-imgproperties-*.png`). Windows 11 Paint: `invalid-selection.png`.
- Decision, in Image Properties and in Resize and Skew: **checked while typing; the
  field gets a red frame, OK turns gray and waits**; no message. Colors measured, the
  same as WinUI's (`#c42b1c`, dark `#ff99a4`). Both fade (167 ms): the accent color of
  OK is a layer over the gray, so only `opacity` moves. The field with the focus has
  Windows 11's button that empties it.
- **Too big counts as wrong too:** over 65535 px on a side or 16384 x 16384 in all a
  canvas stays empty. Before, OK took 70000 px and the picture was gone, with
  upstream's "Woah! The canvas became empty"; a skew close to 90 degrees did the same.
  Opening a file refuses the same sizes
  now (only the number of pixels was checked, D-049).
- Date: 2026-12-22.

## D-061 Just: the Magnifier's levels, zoom from 1 %
- Context: 10 points per click, as in Windows 11 Paint (D-056), is too slow to be
  useful (owner). A difference from Windows 11 on purpose.
- Decision (owner): **1-5 % in steps of 1, to 25 % in steps of 5, then of 25.** From
  600 % a step stays 50, as in Windows 11 (assumption: 25 there would be slower than
  before, 16 clicks instead of 8 to 1000 %).
- **Levels, not additions:** from between two (a fitted picture at 82.5 %) a click goes
  to the next level, so 100 % is always on the way.
- **The lowest zoom in Just is 1 %** (was 10 %, Windows 11's) for everything: slider,
  field, wheel, pinch, Fit to window (a 16384 px wide picture fits now). The buttons
  and presets get 5 % and 1 %.
- At 1 % a picture is a few pixels big, under its own handles: **the Magnifier works
  beside the picture too**, and through the handles of a picture under 48 px.
- Date: 2026-12-22.
- Amendment 1 (2026-12-23, owner; Q97 passed, but simpler is better): **10 to 50 % in
  steps of 10, from 50 % in steps of 25, up to 1000 %** (also from 600 %: no third
  range). **The lowest zoom is 10 % again**, everywhere, as in Windows 11; the presets
  5 % and 1 % go. Still levels, not additions. The clicks beside the picture and
  through its handles were there only for 1 % and go too: at 10 % both buttons work
  on a picture as small as 100x100 px (checked with real clicks). A picture over about
  15000 px does not quite fit the window again.
- Amendment 2 (2026-12-23, owner; Q99 passed): **from 600 % in steps of 50**, as in
  Windows 11 Paint, both ways (650 -> 600 -> 575 %). The Magnifier stays the second
  point of the release's news (D-062).

## D-062 Later: Remove background, rotating a selection; the name of 2.0.0
- **Remove background** (owner): not AI and no model, but a small algorithm of our
  own: from the edges inwards, what is like the background goes (with a tolerance and
  a soft edge). Good for drawings, logos, screenshots, products on a plain
  background; not for hair or a busy photo - that needs a model of 5-170 MB, against
  "lightness first". Same work as Fill with a tolerance, so it shares its code.
  Loaded on first use, no cost before. Stage: **after layers (v3.1)**; Windows 11's
  place for the button: Image group, under Crop. Replaces "omit" in the inventory.
- **Rotating a selection** with a handle above it (`selection-rotate.png`): was in the
  inventory for v2.1 already; now also in SPEC. The text box's too.
- **2.0.0 is "JuStPaint 2.0.0 - Paint++"** (owner). First in its news: custom colors
  that stay, then the Magnifier. (1.8.0 mentioned custom colors only as a preview
  behind the flag; 2.0.0 is the first release that users see them in.)
- Date: 2026-12-22.
- Amendment 1 (2026-12-28): 3.2.0 "Point, Click, Save" is what was ready after 3.1.0 (D-099 to D-102), so Remove background becomes 3.3.

## D-063 Fill and Invert color on big pictures, without a thread
- Context: D-059 Am. 1 wanted a thread of their own (24 million pixels: Fill 0.8 s,
  Invert color 0.9 s on the development machine, the window frozen meanwhile).
  Measured first (`docs/MEASURE.md` 3.8).
- Options: (a) a Worker: the window stays free, but the result comes after 1.1 s
  instead of 0.4 s (the pixels travel twice), and the picture would have to be locked
  meanwhile (drawing, Undo, saving); **(b) less work in the window's thread (chosen,
  owner's OK 2026-12-23).**
- Decision:
  - **Invert color: the graphics card** fills white over the picture in the
    `difference` mode: exact (`filter: invert()` is off by one). Only where every pixel
    is opaque; with transparency, and in black and white, the code from before.
  - **Fill: one function** instead of upstream's two. It fills row by row on whole
    pixels, and gives the filled area as a mask and its rectangle: the same mask is
    painted with a color or a pattern, and will serve Remove background (D-062).
  - **It reads 2048x2048 pixels around the click first**, and the whole picture only if
    the area leaves them. A small area never touches the rest, and a screenshot is
    read once. (1024: 30 ms less for the smallest areas, 480 ms more for one of 600 px
    clicked in its corner.)
  - Shift + Fill (replace a color everywhere) paints the same way.
  - **Pixels that were read are never written back:** they have Brave's noise in them
    (D-035), and a Fill put it into the whole picture.
  - **Undo keeps only the rectangle that was filled** (D-047).
- Found while measuring in the app (the prototype did not show it): once another canvas
  is drawn on a big one, Chromium's next read of it takes as long as reading all of it,
  however small it is. So Fill reads its first look through a small canvas (27 ms
  instead of 170), and Invert color its check for transparency.
- Tested against upstream's algorithm, kept in the tests: random pictures, tolerance,
  transparency, patterns.
- Back to a thread only if a big Fill takes over a second on the owner's old laptop.
- Date: 2026-12-23.
- Amendment 1 (2026-12-23, owner; Q101 passed): 53 Fills of a big picture took 820 ms in
  the middle, one of them over a second (1.4 s). No thread.
- Amendment 2 (2026-12-24, owner): those times are from a newer laptop (i5-8250U), not the
  old one, so the condition above is not checked yet: open until measured there.
- Amendment 3 (2026-12-24, from the audit): the tools that look at the picture.
  - **No freeze at the start.** The free-form path and the Magnifier's frame (Win98) are
    inverted by the graphics card, nothing is read; the color eraser reads small copies. On a
    4096x3072 picture each began with 0.2-0.3 s of nothing; now 1-33 ms (`MEASURE.md` 3.9).
  - **The Color picker is exact.** Brave changed a single pixel that is read in 3 cases of 4
    (black became #000100). It reads the pixel spread over 32x32 and takes the middle value:
    300 of 300 right.
  - **A selection** reads no pixels of the picture and writes none back (the rule above).
  - **Opening an RGBA picture or an autosave** looks for transparent parts as Invert color
    does: an opaque one is read in 1024x1024 pixels, not whole (refines D-035).
  - Tried and taken back: reading all of the picture through a copy too. Fill took 820 ms
    instead of 640, and nothing else got faster in the app.
- Amendment 4 (2026-12-24, owner: Fill takes 1-2 s on the 2nd generation i7, a picture of
  3000x2600): twice as fast, nothing else changes. The background of a big picture always
  leaves the first 2048x2048 pixels, so they were read and filled for nothing: now two thin
  lines through the click tell. Which pixels are alike is found for all of them at once,
  not by asking a function while filling. An area that is a full rectangle is just painted.
  3000x2600, until it is on the screen: 496 -> 208 ms with the graphics card, 848 -> 384 ms
  without it and slowed down 2x. The rest is reading the pixels. Undo could not be made slow
  here (16-72 ms); tried and left: one read instead of two in the autosave's thread (no gain).

## D-064 Color 1 and Color 2: the selected one is the main color, in one place
- Context: mistakes with Color 1 and 2 came back again and again (D-059 Am. 1 and 2,
  D-045 Am. 4). Cause: the engine did not know which color is selected; the Just toolbar
  kept that to itself, and each fix reached one more place (the Color picker, the
  palette, text). The owner checked in the VM (Windows 11 Paint): **the selected color
  is the main one.** With Color 2 selected the left button uses Color 2 and the right
  one Color 1; with Color 1 selected the other way round. The Color picker: the left
  button sets the selected color, the right one the other.
- Options: (a) correct the tools one by one, as so far; (b) swap the two colors inside
  the engine when Color 2 is selected: the eraser and new canvas would change too;
  **(c) one function that says which color a button has, and everything asks it
  (chosen, owner).**
- Decision: `app/src/color-slots.js`, `get_color_slots(right_button)`:
  - `main`: the color of that button; `other`: the second one. A shape: outline `main`,
    fill `other`; a shape with only a fill has it in `main` (as upstream). Text: `main`,
    its Background fill `other`.
  - **The Win98 UI stays 1:1 with upstream:** left foreground, right background, also
    when Color 2 was selected in Just before.
  - Asked by: the tools (`app.js`), Color picker, text box, palette, Edit colors, the
    preview of the brush under the pointer and of the Size slider.
  - ESLint forbids `selected_colors.foreground` and `.background` in `src/just/` and
    `tools.js`: a new tool cannot forget the selection. The exceptions say why.
- Found on the way, the same family:
  - A text box brought back from History had its colors but not which one was selected.
  - A text box open while a Win98 theme changes to Just got the color selected in Just for
    the letters already in it; they keep theirs now, and an empty box has the selected
    one (code review).
  - A polygon drawn with the right button and finished by picking another tool swapped
    its two colors: the button is up by then. Corrected in Just; the Win98 UI does the
    same as upstream.
  - Until the first click the preview of the brush under the pointer had Color 2: "which
    button" was not set yet, and upstream takes that for the right one. Corrected in Just;
    the Win98 UI does as upstream.
  - File > New and opening a picture reset the colors to black and white: Color 1 is
    selected again then, or the left button would draw white on white (assumption, open
    to QA).
  - Ctrl is the Win98 UI's third color. In Just nobody can see that color, but Ctrl with
    the Color picker set it, and Ctrl with a tool then drew with it. Just has two colors
    now; Ctrl changes nothing (assumption, open to QA).
- **Open, not changed until the owner checks in the VM (Q103):** what always has Color 2,
  whichever is selected (eraser, what a moved selection leaves, what Transparent selection
  leaves out, Clear, a bigger canvas, the corners after Skew and a free rotation); the
  right button of the eraser (Color 1 to Color 2); a shape with only a fill (Color 1 or 2
  with the left button?); the text's Background fill with Color 2 selected. The owner's
  answer to the last one named mouse buttons, which a text's background does not have, and
  the text's own color behind it would hide it. Crop is settled: white (D-037).
- Date: 2026-12-23.
- Amendment 1 (2026-12-24, owner's answers from the VM; Q102 passed): the open points are
  settled. A shape with only a fill and the text's Background fill: as built. What always
  had Color 2, and the eraser's right button: D-065. **File > New keeps the selected
  color**, also Color 2, with the colors black and white again; ours selected Color 1
  (the assumption above was wrong). The same when a picture is opened.

## D-065 Just: an empty place is white, not Color 2
- Context: Q103, checked by the owner in the VM. Windows 11 Paint has layers: the picture
  lies on a canvas of its own color, white unless changed. The eraser takes pixels away and
  the canvas shows, whichever color is selected; Windows 98 paints with Color 2 instead.
- Decision (owner): **a deliberate difference between the two interfaces.** We have no
  layers yet, so in Just "nothing there" is white in the picture itself, or transparent on
  a transparent picture. The Win98 UI keeps the background color, as upstream.
  - White now: the eraser (left button, its preview too), what a moved selection leaves,
    the new part of a bigger canvas, the corners after Skew and a free rotation, Clear, and
    what is under a transparent picture made opaque. One function decides:
    `get_empty_color()` in `app/src/color-slots.js`; with layers (v3) it becomes the color
    of the canvas.
  - **The eraser's right button (color eraser): the selected color becomes the other one,**
    nothing else changes. Color 1 selected: 1 to 2; Color 2 selected: 2 to 1. Ours always
    did 1 to 2, so with Color 2 selected it seemed to do nothing. On a transparent picture
    it took the pixels away; now it colors them there too.
  - Assumptions, open to QA: a moved selection leaves transparency on a transparent picture
    also with "Transparent selection" on (upstream paints Color 2 there); the corners of a
    selection that is skewed or freely rotated are empty, so the picture shows through.
- Date: 2026-12-24.
- Amendment 1 (2026-12-24, Q106, the owner's VM; Color 1 was green, Color 2 red): **"Transparent
  selection" leaves out the color that is not selected**: Color 2 with Color 1 selected, Color 1
  with Color 2 selected. Ours always left out Color 2. The Win98 UI: the background color, as before.

## D-066 Image Properties: a new size without reading the picture
- Context: a new size typed in Image Properties (and "Enlarge" when pasting) read all pixels
  and wrote them back, so Brave's noise got into the picture (D-035), and Chromium warned
  about `willReadFrequently`. Dragging the canvas's edge had been changed before (D-037 f).
- Decision (owner): both use the same copy of the canvas, in both interfaces: exact pixels,
  no readback.
- Date: 2026-12-24.

## D-067 Stage F: Just is the default
- Context: the stages A-E of the Just UI are done (D-036); the owner started stage F on
  2026-12-24. 2.0.0 opens in the Windows 11 look.
- Decision:
  - **Whoever never chose a theme starts in Just**, light or dark as the system
    ("just-system"). A chosen theme stays, also "System" (Modern by the system setting).
    Nothing is written to the storage until the user chooses.
  - **A phone still starts in the Win98 UI** (assumption, the owner can turn it round):
    the Just toolbar is wider than a phone's screen and its sliders cover the picture; the
    touch interface is v2.5. A phone = the main pointer is a finger and the window is under
    600 px wide or high. Not by the size of the screen: Brave makes that up. Just can be
    chosen there too.
  - Win98 UI: Extras > Themes has Just Light and Just Dark for everybody. The developer
    flag is gone; an old one in the storage does nothing.
  - **The title bar of the installed app** has the theme's color from the first moment:
    `index.html` and the manifest have Just's, `theme.js` alone changes it. Before, every
    start of Just began with a navy bar.
- Date: 2026-12-24.

## D-068 Just in Polish, and a language setting
- Context: every text needs a Polish translation (D-024), but the Just UI had none: "until
  it is localized". With Just as the default (D-067) a Polish user would start in English,
  with the engine's windows in Polish between it.
- Decision (stage F; the words are open to the owner's QA):
  - All of Just goes through `localize()`, most of it in the shared parts (buttons, lists,
    windows, menus). The Polish words follow Polish Paint: "Selektor kolorów", "Kontur",
    "Pędzel kaligraficzny".
  - **Menu letters:** where the Polish word lacks the English letter, it gets its first one
    ("&Plik": Alt+P), as Polish Windows does. The Win98 menus keep "Plik (F)" (D-024).
    The tools' keys (P, B, T, E) and Ctrl keys are the same in both languages.
  - **Settings > Language** (English, Polish), as in the Win98 UI's Extras: it needs a
    reload and asks before it.
  - Project News stays in English in both languages, as before.
- A test walks through the interface in both languages and finds every text that is the same.
- Date: 2026-12-24.

## D-069 README and About say what it is and why, in one sentence and three points
- Context (owner, 2026-12-24): a friend asked what JuStPaint is and what for, and "a better
  Paint" said nothing. Most people come from the ordinary Paint and do not know JS Paint; nearly
  all the work goes into Just.
- Decision:
  - **Facts, no adjectives; first why, then how easy it is, details last.** One sentence: works
    like the Paint of Windows 11, on every system. Three points: (1) you already know it; (2)
    nothing to set up: under 2 MB, one click, offline, updates itself, smooth on a 14-year-old
    laptop; (3) you can check it: open source, no telemetry, the tests.
  - **README:** that, with a picture of Just; Just, with what it lacks; then **a section on JS
    Paint**: the thanks, the owner's story, what somebody coming from it gets, what is gone.
    The rest below. The note on the only official copy moves to Install.
  - **The classic themes stay for good:** JS Paint's own, a tribute to Isaiah Odhner, and for
    everyone who likes the old workflow better. No new features there, but they run on the same
    engine: its speed, its fixes, Ctrl+wheel zoom. Settings > Classic interface says so too.
  - **JS Paint 1.1.0 stays the benchmark** for every version (`MEASURE.md`).
  - About (Win98), Settings > About (Just) and the repository's description on GitHub get the
    same points in one to three lines (amends D-038's texts).
  - **Only what was measured or can be checked.** Not "better", not "trusted". Lighter than
    Windows 11 Paint: not yet; public numbers contradict each other and a web app also needs its
    browser's engine. The owner's VM decides (Q110, `MEASURE.md` 2).
- Date: 2026-12-24.
- Amendment 1 (owner, 2026-12-24, Q111): **the README's earlier text comes back, it was
  better;** the points above are kept in `archive/pitch-ideas.md` for the stage before going
  public. What 2.0.0 made untrue in it is corrected (Just is the interface it opens in).
  **The three lines in both About windows go:** nobody asked for them.
  The description of the app in the browser's install window is the owner's: "The definitive
  Paint experience - 100% FOSS, Optimized, No Spyware. Just Paint!", with the release picture
  (Just with the logo and About) as its screenshot.
  Next to Windows 11 Paint (the owner's VM): its package takes 436.4 MB, JuStPaint under
  2 MB; but it starts about 0.3 s sooner (medians 1.9 and 2.2 s) and needs less memory (about 86 MB against 120 MB,
  Edge's processes with ours). So the size is what we may say, "lighter" and "faster" not.

## D-070 Just's brushes get soft edges, the first thing in v2.1
- Context (owner, 2026-12-24): what tells the Paint of today from the one up to Vista at first
  sight is the edge of a stroke. Every brush of Windows 11 Paint is anti-aliased, ours are full
  pixels, as in Windows 98 (both at 1000 %: `captures/reference/brush-1000zoom.png`,
  `just/brush-1000zoom-just.png`).
- Decision (owner): Just's brushes get the edges of Windows 11 Paint, before anything else of
  v2.1 (D-037 had only put them into v2.1). The Win98 interface keeps its full pixels (D-031).
- Measured so far, the smallest Brush (`captures/reference/brush-aa-notes.md`): stamps land on
  quarters of a pixel, the edge fades over 0.73 px, and overlapping stamps do not add up: the
  highest coverage counts. The other brushes, sizes and shapes: from the VM (Q113).
- Date: 2026-12-24.
- Built so (2026-12-24, `just-brush.js`): for each piece of a stroke Just works out how much of
  each pixel the brush covers and keeps the highest value, a byte per pixel, until the stroke
  ends; the mask gets it as opacity. Rejected: the canvas's own anti-aliasing (where two pieces
  of a stroke meet, their half-covered pixels add up: a hard, bumpy edge) and drawing the whole
  stroke again in every frame (slower the longer it gets).
- A stroke turns and ends on whole pixels, as in the screenshot (flat, sharp tops and ends);
  the values in between come from the slanted parts. Straight strokes are sharp in every size.
- The edge is 1 px wide for now. Windows 11's is a little steeper (one click of size 3: the
  corners 0.2, ours 0.59): to be set from Q113, together with the shape of the calligraphy nibs,
  the Airbrush, and whether shapes and lines are soft too. The Pencil and the eraser stay hard.
- A black and white picture keeps full pixels: it has no colors in between.
- **Amendment 1 (2026-12-24, measured in PNG files from the VM):** "every brush is anti-aliased"
  was too wide. In Windows 11 Paint only the Brush is soft (and the textured brushes, not built
  yet); the Calligraphy brushes, Airbrush, Pencil, eraser, lines, curves and shapes have full pixels.
  - Brush: the coverage is a smooth step from 0 at size / 2 to 1 at one pixel (or size / 10, if
    less) further in. A click of 10, 30 and 80 px has Paint's pixels exactly.
  - Calligraphy: the nib is a slanted line without thickness, as long as the size, that sweeps full
    pixels; only the line's ends are soft. A short stroke in Paint's picture is the same pixel by
    pixel. (The thick nibs in the picture were clicks with a little drag.)
  - Different on purpose, because Paint leaves holes there: a click without a move and a stroke along
    the nib draw a thin line, and 1 px is at least half covered everywhere.
  - Airbrush: dots spread evenly over the circle (upstream's `~~` puts twice as many on the middle
    row and column; the Win98 UI keeps that, D-031), and its lowest size is 4 px, as in Paint.
  - The square brush, which only the Win98 UI offers, stays a square with full pixels in Just.

## D-071 The Opacity slider
- Context: v2.1 (SPEC 10). In Windows 11 Paint it is "for the Pencil and Brush tools" and lets
  strokes be layered (Microsoft, 2025-09-17); until now a "Coming soon!" dummy in Just.
- Decision: one opacity for the pencil, the brushes and the eraser (in the VM the slider is there
  with the eraser too), 1 to 100 %, kept until the app closes, as the sizes.
- A stroke has it as a whole: where it crosses itself it gets no darker. The next stroke lies on
  the one before.
- Shapes have none, so their card is only Size (in Windows 11 they have no slider at all; Size is
  our addition, D-037). A black and white picture is always painted at 100 %.
- In the engine it is one number that Just sets (`set_stroke_opacity`), 1 in the Win98 interface.
- **Amendment 1 (2026-12-24, owner in the VM):** 0 to 100 %, and each tool keeps its own value: the
  Pencil, the brushes, the Airbrush, the eraser (the same split as the sizes). At 0 % nothing is
  drawn and Undo gets no step.


## D-073 The audit before 2.0.0: what left the code, and why
(D-071 and D-072 are on the branch `v2.1`.)
- Context (owner, 2026-12-24): find what is repeated or too complicated, make it simpler and
  faster, change no behavior, add no bugs; "no slop".
- Done in four parts (the Win98 shell, `functions.js`, Just, the tools), each read line by line
  first, then changed in small commits. `app/` got 49 KB smaller (1,883,688 -> 1,834,487 B),
  every bug found on the way got a test that fails on the old code.
- **Removed, because nothing in this app can reach it (D-012):** upstream's hooks for running
  inside a page of 98.js.org, its test hooks, the developer flags `dev_edit_colors` and
  `dev_theme_tool_icons`, docking of the Win98 boxes at the right and the bottom, their scale,
  fallbacks for browsers that cannot run the app, styles and exports without a user.
- **The interface waits for its stylesheet at the start.** Before, a slow one let Just open the
  picture at 10 %, and a theme change was signaled up to three times.
- **Kept on purpose:** leaving full screen on an iPad before a reload; edited colors at a theme
  change (a "fix" would lose them); File > New with the size of the last start; the page for
  Internet Explorer (D-023).
- Not worth it: Just without the Win98 menus (50 KB of heap, 3 ms), fewer toolbar updates while a
  selection is dragged (0.2 ms).
- Date: 2026-12-24.

## D-074 Closing without saving: the app asks at the next start
- Context (owner, 2026-12-24): the window's X and Alt+F4 close the app without a word, and the next
  start is an empty picture, so the drawing seems lost. It is not: the autosave has it (File >
  Manage Storage). The owner wanted the same window as File > New when closing.
- That cannot be done: while a page closes, the browser only shows its own question
  (`beforeunload`), in its own look and words. File > Exit already asks with ours.
- Options: (1) our window at the next start; (2) open the last drawing without asking; (3) the
  browser's question at X. **Decision (owner): (1), in both interfaces, still in 2.0.0.**
- Rules:
  - "%1 was closed without saving." with **Open** and **Start new**. In Just the Fluent message box,
    in the Win98 UI its own. English and Polish.
  - Only at a start without a session in the address and without a file (a reload and Open With
    never ask), only if that drawing was not saved to a file and its autosave is still there.
  - Never for a drawing that is open in another window (Web Locks can tell: a lock per session).
  - "Start new" deletes nothing: it stays in Manage Storage, and is not asked about again.
- First to check: whether the last stroke before X reaches the autosave (it is written when the
  page is hidden, but nobody has tested a close right after a stroke).
- Date: 2026-12-24.
- Amendment 1 (2026-12-24, built): **the last stroke did not reach it.** The autosave copies,
  encodes and stores in turns, and the browser drops all of that with the page: a window closed
  within a second of the last stroke lost it (a 3000x2600 picture: within more than a second), and
  so did a reload. Now a page that closes with something not stored yet hands its pixels to
  the **Service Worker**, which outlives it, encodes and stores them (`hand_over()` in
  `sessions.js`, the end of `sw.js`). It costs one read of the picture, only then. A page that
  reads an autosave waits until the worker is done.
  - Remembered are the last 20 such drawings, not one: two windows closed at once are asked about
    at two starts, the last one first.
  - A drawing that was opened again this way still counts as not saved, also after a reload:
    File > New asks about it, and so does the next start. It has its old name back, without the
    extension (the autosave is a PNG).
  - Escape is no answer: asked again at the next start. "Don't save" in File > Exit or File > New is
    one: not asked again. Somebody who draws before the question can appear is left alone.
  - Where the browser has no Web Locks (plain http, not localhost) there is no question.

- Amendment 2 (owner, 2026-12-25, after Q116; v2.1):
  - The title did not fit into the window (a wide font): titles of message boxes in Just go on in a
    second line, and this window is wider.
  - **"Start fresh"** instead of "Start new", in both interfaces. A new picture is called
    **"Untitled"** in Just, as in Windows 11 Paint; in the Win98 UI it stays "untitled" (D-031).
  - **A switch in Settings > General, "Ask about unsaved drawings"**, on by default. Off: no question
    at the start, in both interfaces; the drawings stay in File > Manage Storage.
  - The tour (D-076) gets a page about it, with the same switch, so it can be chosen there.

## D-075 History in Just gets a look of its own
- Context (owner, 2026-12-24): the History window is upstream's plain list with a `<select>`, also
  in Just. It has to look as good as the rest: Fluent, as if Windows 11 had it, with animations as
  polished as ours. (Windows 11 Paint has no History window, so there is nothing to copy 1:1.)
- Decision: a Fluent window in Just for the same commands and the same history; the Win98 window
  stays as it is (D-031). Not in 2.0.0's way: it comes after D-074, in v2.1.
- Proposal, to be shown to the owner as pictures (light and dark) before it is finished:
  - a row per step: a small picture of what it changed or our Fluent icon, the name; the current
    step with the accent bar of our lists, the undone ones dimmed;
  - Timeline and Branches as a segmented control instead of the `<select>`; branches drawn with a
    thin line, not only indented;
  - a click goes there, arrow keys too; new steps slide in, the mark glides to the current one;
    only `opacity` and `transform`, off with Settings > Animations.
- Limits: small pictures only for the rows in view, from the kept snapshots (D-047), given back
  when the window closes; nothing loaded or drawn until it is opened (D-048).
- Date: 2026-12-24.
- First version (2026-12-24, branch `v2.1-history`, pictures shown to the owner): **one list instead of
  Timeline and Branches.** Every step in the order it was made; a line at the side joins them, and steps
  that were undone and left behind stand on a line of their own, as in a git graph. So there is
  nothing to switch, and an ordinary history looks like a plain list. **The owner's OK: 2026-12-25.**

## D-076 The first time in Just: an entrance and a short welcome
- Context (owner, 2026-12-24): the first start in Just, also the first change from the Windows 98
  look to it, should come in with a beautiful animation as in Windows 11, and a welcome window:
  our logo (animated, if it can be done), the name, "JS Paint without the Pain"; "Skip" at the
  lower left (gray), "Next" at the lower right (the accent color); on its pages Donate, JS Paint
  and its author, the performance next to it, and why the owner made this.
- Decision: wanted. Shown **once** per browser, in both cases; it can be opened again from
  Settings > About. After that only a short entrance when the look changes.
- Proposal, to be shown to the owner as pictures before it is finished:
  1. **Hello:** the logo, the name, the one sentence of D-069.
  2. **What you get:** the three points of D-069; the performance in one line, two measured
     numbers next to JS Paint 1.1.0, not a table.
  3. **Why, and thanks:** the owner's story in a few sentences, the thanks to Isaiah Odhner with a
     link to JS Paint, and Donate as a quiet link. The last button is "Start painting".
- Limits:
  - Three pages at most, and never in the way: Skip on every page, Escape, a click outside. Nobody
    opens Paint to read; a file opened with the app and D-074's question come first.
  - The first drawable moment may not come later (measure it): the welcome loads after the app is
    ready, only then (D-048), and is animated with `opacity` and `transform`, off with
    Settings > Animations and `prefers-reduced-motion`.
  - Donate is only there when it has an address (D-038): a "Coming soon!" on the first screen
    would look unfinished.
  - One window at the first start, not two: the notice on GitHub Pages copies (`pwa.js`, what
    GitHub receives) becomes a line in it. It must stay as clear as it is now.
  - Facts only (D-069). About Windows Paint only what anybody can check: Windows only, from the
    Microsoft Store, closed source, AI and sign-in in the window. Not "buggy".
  - Not on phones: they start in the Windows 98 look (D-067). English and Polish.
- When: after D-074, before the project goes public. Proposed for 2.0.0, the version that brings
  Just; it needs no engine work.
- Date: 2026-12-24.
- Amendment 1 (owner, 2026-12-24): **two ways out of the first page, and a tour.** Replaces the
  three pages above; the limits stay.
  - **First page:** the logo comes in animated, the name, the one sentence, free and open source;
    two bars that shoot from left to right, the start time of JuStPaint and of Windows 11 Paint;
    Donate (once it has an address) and the link to GitHub. **"Just paint"** closes it and one can
    draw; **"Next"** starts the tour.
  - **The tour**, as a phone shows what is new after an update: one function per page, each with a
    small animation of what it does (the toolbar that folds, custom colors that stay, the
    Magnifier, soft brushes, a shape with handles, Undo and its memory, the size next to JS Paint
    and Windows 11 Paint), then the owner's story and the thanks to JS Paint. "Just paint" is on
    every page.
  - **The numbers are measured, never estimated (D-069).** Ours can be live: this very start, on
    this computer. A bar for Windows 11 Paint next to it would be another computer's, so the two
    compared bars come from one computer, and say so (Q110, 3); the live time stands on its own
    line. A first visit also downloads the app: its time is not shown as the start time.
  - **Drawn, not filmed:** the animations are our own icons and parts of the interface moved with
    CSS, no videos; the tour is loaded only when it is opened.
  - **When (left to me): v2.1**, not 2.0.0. The tour shows what v2.1 brings (soft brushes, Opacity,
    shapes with handles, History), 2.0.0 is otherwise done, and nobody but the owner sees it before
    the project goes public. It has to be ready by then.
- Measured (2026-12-24, Q110, the owner's VM): from the click to a window one can draw in, 3 starts
  each: Windows 11 Paint 1.7-2.2 s, JuStPaint in Edge 2.1-2.7 s, Edge starting with it. So two bars
  against Windows 11 Paint would show us losing. Left for the first page: our own start, live, and
  the bar next to JS Paint 1.1.0. The owner decides with the pictures.
- Amendment 2 (owner, 2026-12-24, after the pictures: "ogień"): **built, with a first page of the owner's.**
  - In the middle the blue **"Just Paint!"**, under it the race of two bars, JuStPaint 304 ms and JS
    Paint 1.1.0 543 ms (one computer, `MEASURE.md` 3.2a), under that the links: Donate (once it has an
    address), GitHub, Privacy Policy. In the lower corners "Made by WiN" (only WiN is a link) and the
    quiet "Take the tour". "Just Paint!" is as big as that one, and the page has air: the links stand
    at its bottom (owner, second and third look).
  - Seven pages of the tour, one thing on each, ending with the owner's why and the thanks to JS Paint.
  - Shown once per browser: at the first start in Just or the first change to it, also after an update
    from an older version. The question about an unsaved drawing (D-074) and a picture opened with
    the app come first; then it waits for the next start. Not in a window too small for it.
    Settings > About opens it again.
  - At the start one window at a time: Brave's notice waits for the next start, the one about
    GitHub Pages is a part of the first page.
  - The strokes that draw themselves are the one exception to "only `opacity` and `transform`": they need
    `stroke-dashoffset`, once, for a second, in a small picture.
  - The words are open to the owner's changes: `just-welcome.js`, in Polish `pl/localizations.js`.

## D-072 A new shape stays open to changes
- Context: D-059 Am. 1, the owner's answers from the VM (Q92): a shape that was just drawn has a
  frame with handles. It can be moved, resized, and gets another color, outline, fill and size;
  Escape or Ctrl+Z take it away; a click outside or another tool puts it on the picture, and
  from then on only Undo helps. Planned for v2.1.
- Decision (`just-open-shape.js`): **the picture always has the shape**, from the first moment;
  the frame only takes it off and draws it again, into the same step of the history. So saving,
  autosave, Undo and every command of the Image menu need to know nothing about it, and nothing
  can get lost. Rejected: a shape that lies over the picture until it is put down, like a
  selection: a second state that every one of those would have to handle.
- For the shapes drawn by one drag: Line, Rectangle, Rounded rectangle, Oval, and later the ones
  that are dummies now. Curve and Polygon are drawn as before.
- The Colors: the outline keeps the place (Color 1 or Color 2) of the button it was drawn with,
  so choosing another color for that place changes it, whichever is selected by then.
- Ours, to check in the VM (Q114): the arrow keys move it by a pixel, Enter puts it down,
  Delete takes it away; a click without a drag draws no shape (it only puts the last one down).
  **Checked there 2026-12-25:** the arrows and Delete do the same; Enter does nothing (ours stays: it
  harms nothing). A line has a handle at each end and no frame, and Curve and Polygon get the frame
  once they are finished: both still to do, with the rotation handle.
- The Win98 interface keeps its way (D-031).
- Date: 2026-12-24.
- Amendment 1 (2026-12-25, recorded in the VM, `captures/vm/rec/open/`):
  - **Line:** a handle at each end, no frame. An end moves alone; the line itself moves all of it.
  - **Curve and Polygon** stay open too, once they are finished by hand (not by another tool). A curve's
    frame goes around the points that bend it, not only around the curve. Bent once, it goes three
    quarters of the way to the pointer (ours went half of it; the Win98 UI still does).
  - **The round handle turns a shape** around its middle, and the frame with it: 25 px, 22 px over the
    frame, gone while it is dragged. The shape is drawn anew from its outline, so nothing gets blurred,
    and the corners of a Rectangle stay sharp. Not for a line. Its handles work in the turned frame
    (`Handles.js`, `get_angle`): the side across stays where it is.
  - Assumed, open to the owner's QA: Shift turns by 15 degrees.
- Amendment 2 (2026-12-28, seen in the VM): **an open shape follows the selected color:** Color 2 selected gives it that one for its outline and Color 1 for its
  fill, and back. Until then a shape drawn with the right button has them the other way round.

## D-077 Windows 11 Paint's other 17 shapes
- Context: the shape grid had 6 working shapes and 17 dummies. The owner drew all 23 in the VM
  (2026-12-24): once with a 1 px outline, once with 8 px and a solid fill.
- Measured there, pixel by pixel: every shape has a fixed outline in a box of 100 x 100, with
  corners at whole percents (fitted to 0.1). Curves: the rounded callout's corners are 17 % wide,
  the oval callout is an ellipse down to 88 %, the cloud is 11 arcs that go on a little inside each
  other and three bubbles, the heart is four curves. No pixel is half covered. A 1 px line has one
  pixel per column or row; a thicker outline is round at the corners.
- Options for the drawing: (a) the engine's polygon (WebGL, thick lines stamped with a round
  brush), as the Oval; (b) the canvas's own paths, their soft edges made hard afterwards: reading
  the pixels back is slow, and Brave changes them; **(c) rows of whole pixels worked out from the
  outline (chosen):** exact in every size. A shape of 3000 x 2000 px in a test browser without a
  graphics card: 7-35 ms, the engine's Oval 370-4200 ms.
- Decision (`app/src/just/just-shapes.js`):
  - **One table of SVG paths, for the picture and for the toolbar's icons.**
  - They are tools like the engine's, made by the same function (`set_up_tool` in `tools.js`), but
    **not in its list `tools`: the Windows 98 Tool Box is made from that one** (D-031). Changing to
    a Windows 98 theme with such a shape chosen picks the Rectangle.
  - Colors (D-064), outline, fill, Size, the open shape with its frame (D-072), Undo (D-047) and
    the preview below 100 % come from there; nothing was written twice.
- Compared with the owner's two pictures: no pixel of an outline is further than 1 px from Paint's;
  of the cloud a few are 1 px sideways and 1 px down.
- **Assumed, open to the VM (Q119):** a thick outline lies inside the box, as our Rectangle's; in a
  flat box everything is stretched with it, also the callouts' round corners (all shapes were drawn
  square); a shape is upright whichever corner the drag starts from; without an outline the fill
  has the whole box; a shape smaller than its outline is thick gets the outline's color all over,
  as our Oval.
- Seen, not changed: Paint's Rounded rectangle has corners of 1/6 of its side; ours has the 8 px of
  Windows 98.
- Date: 2026-12-24.
- Amendment 1 (2026-12-25, after the first recordings in the VM):
  - **Just's Rounded rectangle gets Paint's corners** (owner): 1/6 of the width and of the height, so a flat
    box has flat corners. It is 1 % smaller than its box, as there. The Win98 one keeps its 8 px.
  - **The middle of an outline lies on the dragged box, for every shape of Just.** The assumption above
    (inside the box) was wrong: 100 px dragged with 8 px give 108 px in Paint. One place in
    `tools.js` widens the box; the shapes themselves draw as before. In the Win98 UI it stays inside.
  - Confirmed: a flat box stretches the callouts' corners and the cloud; a shape is upright whichever
    corner the drag starts from; without an outline the fill has the whole box.

## D-078 The five brushes with a texture
- Context: Oil brush, Crayon, Marker, Natural pencil and Watercolor brush were dummies in Just. Recorded in
  the VM (2026-12-25, `captures/vm/rec/`): straight lines, a wave and a loop at 10, 30 and 80 px.
- What Paint does: a **ribbon** as wide as the size, cut straight at both ends, turned with the direction.
  Its texture starts anew with each stroke and lies along the way, always the same one. Oil and
  Watercolor begin as a frayed tip and fade out over half their size past the end. Where a ribbon
  crosses itself the color adds up. A click without a move draws nothing. **Every brush has a size and an
  Opacity of its own**; they start at 30 px (Natural pencil 4), the smallest is 4 px (Natural pencil 1).
- Options for the textures: (a) pictures cut out of Paint's strokes: Microsoft's work, so no; (b) our own
  pictures: more files to load; **(c) our own noise, computed when a brush is first used (chosen):** no
  bytes to download, tuned to the measured means and to how much they vary. So they look alike, not
  pixel by pixel the same.
- Decision (`app/src/just/just-ribbon.js`): between two cross-sections of the ribbon two triangles, each
  with the texture's place running along; neighbors share their edge, so nothing is painted twice. The
  direction is smoothed over a third of the size: the pointer moves on whole pixels, and a wide
  ribbon would tremble. It also never turns so fast that its inner side goes backward, and a short step to the
  side waits for the next one: else up to 4.6 % of the pixels were painted twice, as dark stripes. They go into the stroke's mask like the soft Brush (D-070), so Opacity,
  Undo, the preview and the commit know nothing about them.
- The Win98 interface and the black and white mode do not have them: the round Brush instead (D-031).
- The Airbrush in Just: about 345 dots a second at every size, as measured there (ours had up to six times
  as many at 80 px).
- Also seen: Paint's Calligraphy brushes draw nothing at a click; ours leave their line (it stays), and
  Paint's 1 px Brush has holes in quick flat lines; ours has none.
- Date: 2026-12-25.
- Amendment 1 (2026-12-25): the sizes at every start are Paint's too: the Brush 3 px (4 before), the Airbrush
  8 px (9 before), as lines and outlines have 5 px since D-059 Am. 1. The Win98 UI keeps its own.

## D-079 File > Recent, joined with History
- Context (owner, 2026-12-25): File > Recent is gray. The app should remember what was open lately, as
  Windows 11 Paint does, and that should be joined with the new History (D-075), which Paint does not
  have at all.
- Checked: Brave gives a page no lasting access to a file it opened (`showOpenFilePicker` does not
  exist there; only "Open with" of the installed app brings a handle). A list of names alone
  would open nothing. But **every picture that was open already has its autosave here** (File >
  Manage Storage), saved or not.
- Decision (owner's OK the same day):
  1. **File > Recent:** the last 10 pictures, the newest first, each with its name, a small
     picture and when it was last here (Paint has names only). A click opens our copy, after the usual question about
     unsaved changes. The name and the format go into the autosave (`storage.js`); no new store, no new permission.
  2. **The History window gets "Earlier drawings"** under the steps: the same ten as small pictures.
     So one window has the steps of this drawing and the drawings before it.
  3. Settings > General: "Remember recent drawings"; off empties the list. Removing one: Manage Storage.
  4. Later (v2.2), only if measured well: **the steps themselves survive a restart** (Undo and History of a
     drawing that is opened again). It costs disk and work at every autosave, so its own decision.
- Not in the list: a drawing that is open now, in this window or another one (one drawing in two windows would
  overwrite itself); a canvas nobody drew on (each start leaves one); autosaves from before this version, which
  cannot be told from such a canvas (they stay in Manage Storage); the same file with the same size twice.
- The opened copy is as the drawing was in the app when it was last open, not as the file is on the
  disk now. In Brave there is no other way; a line under the list says so.
- The proposal also said that Save would write into the same file where there is a handle. Wrong: Save always
  downloads a file here (D-010, `enable_fs_access_api` is off), so no handle is kept.
- Also: a reload keeps the drawing's name and format (it was "Untitled", a PNG, before), and whether a file
  has all of it: a drawing left with "Don't save" and opened again still asks.
- A session does not write before the canvas shows its own picture (code review): with two quick clicks the
  first drawing's autosave got the picture that was open before, for good. The same could happen before
  with the browser's Back button.
- The small pictures are decoded one after another when they are first shown, not stored.
- In Just; the Win98 UI has its own gray "Recent File", which could get the names later (D-031).
- Date: 2026-12-25.
- Amendment 1 (owner, 2026-12-27): **the steps do not survive a restart, for now** (point 4). A prototype works and costs next to
  nothing at run time, but it is 44 KB more, a rewrite of the autosave, and what was painted over or cropped away
  would stay on the disk. The prototype is kept; to be thought about again in a later stage.

## D-080 Textures for outlines and fills
- Context: the lists Outline and Fill of the shapes had five dummies: Crayon, Marker, Oil brush, Natural pencil,
  Watercolor brush. Recorded in the VM (2026-12-25, `captures/vm/rec/open/outlines.png`, `fills.png`).
- What Paint does: the outline is the ribbon of that brush, wound around the shape clockwise; at 8 px its ends
  thin out where it starts. The fill is made of short strokes of the brush from left to right, one beside
  the other, cut off sharp at the shape; it starts with the shape's box, so it is always the same.
- Decision (`just-ribbon.js`, `just-shapes.js`):
  - **The outline is our ribbon** (D-078) along the path, its sides meeting in the corners. Where it meets
    itself nothing adds up. Only the tiles it touches are colored: half the time of the whole box on a big shape.
  - **The fill is a tile of 512 px made of our ribbon's strokes,** when a texture is first used (0.1 to 0.3 s),
    then a pattern: as quick as a solid one. Tuned to Paint's: how much it covers (within 3 %), and how much
    that varies. No bytes to download.
  - For all shapes, also a line, a curve and a polygon. **A line and a curve have an outline list now,** as
    there, and with "No outline" they are empty.
  - A turned shape keeps its fill level (assumed, open to the owner's QA).
  - The Win98 interface and the black and white mode have none (D-031), as with the brushes.
- **Without an outline the fill has the other color, as in Paint** (left button: Color 2, right: Color 1; owner,
  2026-12-25). It had the button's own one, as in MS Paint 98; the Win98 UI keeps that (D-031).
- Date: 2026-12-25.
- Amendment 1 (2026-12-26; owner: the Crayon outline and the Oil fill look different, thick outlines look broken).
  Recorded again in the VM, `captures/vm/rec/big/`: every texture at 14, 40 and 50 px, all shapes, five big fills.
  - **Paint's outline is not the brush drawn along the shape.** Oil brush and Watercolor brush are one picture,
    stretched over the whole length: the same at every tenth of it, whether that is 280 or 1200 px; the Watercolor
    gets paler to the end. Crayon and Natural pencil repeat, with a grain half as big as the brush's. Marker is
    the solid outline at 75 %. So outlines get textures of their own (still our noise, no bytes to download).
  - **Corners:** the ribbon turns in three steps (0.15 of the thickness before the corner, 0.16 and 0.3 after it),
    and what lies over itself adds up. Ours met in a miter, which pulled the texture apart: the wider, the worse.
  - Each shape starts and turns as there (the arrows, the Pentagon... go to the left).
  - The fills are made anew: long strokes that thin out toward their right end (Oil, Watercolor), bands of grain
    with pale gaps (Crayon, Natural pencil). They repeat after 512 px, as there.
  - Paint ends at 50 px (also with Ctrl+"+"). Our Size slider goes on to 248, so wider outlines are ours to define:
    the same, only bigger.
  - Rejected: letting the graphics card draw it (canvas transforms or WebGL): soft or doubled edges between the
    pieces, other results on other machines. Rows of whole pixels with a table look-up are quick enough.
- Amendment 2 (2026-12-26): **in Just every shape is drawn by our rows of pixels** (D-077 c), also Line, Curve,
  Rectangle, Oval and Polygon, which were still the engine's: one way for solid and textured, no WebGL context for
  an Oval. The Win98 UI keeps the engine's (D-031).

## D-081 The round handle turns a selection
- Context: Windows 11 Paint has the same round handle over a selection as over a shape (D-072 Am. 1). Recorded in
  the VM (2026-12-25): the frame turns with it and is gone while it turns; the pixels stay whole ones, no
  half colors.
- Options: (a) a selection with an angle, which moving, copying, cropping, saving, the autosave and the history
  would all have to know; **(b) what is turned is drawn into a new upright selection around it (chosen,
  `just-turn-selection.js`):** the engine knows nothing, only gives two hooks. The frame that is shown is
  turned, with handles of its own.
- Always drawn from the pixels as they were before the first turn, so turning again and again loses nothing. Flip,
  Resize and Invert take what is seen as the new selection.
- Shift turns by 15 degrees (ours, Paint has nothing there). Undo passes over it, as over moving a selection; a
  selection that comes back with Undo or Redo has an upright frame.
- Open: **the text box.** Paint's inventory shows a round handle there too, but none was seen in the recording
  (a wide box, 96 px letters). Our editor would have to work turned: a decision of its own, not in v2.1.
- Date: 2026-12-25.
- Amendment 1 (2026-12-26; owner: a handle of a turned selection seemed to belong to an unturned one, and nothing
  showed the new size before the button was up). Recorded in the VM:
  - **A handle resizes a selection at once**, turned or not: Paint shows the pixels at their new size, and no
    frame meanwhile. It scales without half colors, and always from the pixels as they were first: made tiny and
    big again, nothing is lost. Dragged past the other side it stays 1 px wide.
  - So what is kept of a selection before it was turned (D-081 b) is kept from the first resize on, too.
  - The dashed box while a handle is dragged stays the Win98 UI's way (D-031), and that of the canvas itself.
  - The text box is not turned in 2.1 (owner, 2026-12-26: later).

## D-082 What is turned off costs nothing
- Context (owner, 2026-12-25): who turns off the animations or the recent drawings wants the most speed; then
  their code and pictures must not be loaded or kept in memory either.
- Decision: a switch in Settings is asked **before** anything of its feature is loaded, and turning it off lets go
  of what is loaded already.
  - "Remember recent drawings" off: File and History load neither `just-recent.js` nor the list of
    autosaves; the small pictures and the list are given back at once.
  - "Animations" off: no rule of the animations applies and no timer runs (D-054, D-056). What it saves is
    measured with `scripts/bench/animations.mjs`, not claimed.
  - Measured, both off (`docs/MEASURE.md` 3.10): 18 MB of memory and 26 MB of GPU buffers less.
  - "Ask about unsaved drawings" off: the start does not look into the autosaves.
- The same for every later switch.
- Date: 2026-12-25.

## D-083 The update check: as rare as it can be, and Settings > Updates
- Context (owner, 2026-12-26): could the installed app stop asking GitHub (Microsoft) for updates, with a switch in
  Settings and a button "Check for updates"?
- Researched and measured (Brave Origin 159, a server that logs every request; `captures/audit-2026-12-26/updates.md`):
  - **No web app can turn it off, in any browser.** The browser itself asks for `sw.js` after every start of an
    installed app ("Soft Update" in the specification has no way out). Tricks that get around it risk an app that does not start
    offline. So no switch: it would promise something false.
  - **But the app caused most of the checks itself:** 6 in a session with 5 strokes. Every new Worker made from a file
    counts as a start, and the autosave's Worker ends after 5 s without work: so the server could see roughly when somebody draws.
  - Chrome and Edge (not Brave) may also ask for the page itself at every start, beside the offline copy.
- Decision:
  1. The autosave's Worker starts from a `blob:` address: **one check per start or reload, none while drawing** (6 -> 1
     measured). The CSP gets `worker-src 'self' blob:`; scripts still come only from our own files. Rejected: a Worker that
     never ends (8 MB).
  2. One rule in `sw.js` (`addRoutes`) stops the second question of Chrome and Edge.
  3. **Settings > Updates:** "Check for updates" says whether a new version is ready, "What's new" opens the news, and one
     sentence says who asks whom.
  4. `PRIVACY.txt` says what the server learns (also which version is installed) and how to have no check at all: an own copy on
     localhost, or a line in the hosts file (measured: the app starts and works).
- Later: the header `Connection-Allowlist` (Chromium 161) could turn it off, but only on a host where we set headers
  (Malinka), not on GitHub Pages.
- Date: 2026-12-26.
- Amendment 1 (2026-12-26, owner): **no Settings > Updates.** It makes sense only in an app that neither checks nor updates
  by itself; here the browser does both, so nothing in it changed anything. Points 1, 2 and 4 stay (one check per start is the
  fewest a web app can have). The news are behind the megaphone, as before. `check_for_updates()` goes too.
- Amendment 2 (2026-12-26, owner): "Check for updates" is in Project News now, and `check_for_updates()` with it (D-088).

## D-084 The audit before 2.1.0: what it changed
- Context: the owner wants 2.1.0 as free of bugs as it can be. Six audits by hand and script (drawing, text, selections and files,
  autosave and history, the interface, updates) and a tester that clicks at random found about 60 bugs, most of them older than 2.1.
  Reports: `captures/audit-2026-12-26/`. Each fix that could lose a drawing has a test (`tests/lost-pixels.spec.js`...).
- What changes how the app behaves, in both interfaces unless said otherwise:
  1. **Ctrl+Z with the button still down takes back only what is being drawn.** It took the step before, too. (A fix of
     lost work, so also in the Win98 UI, D-031.) Ctrl+A or a tool's letter ends the stroke, which stays.
  2. **A saved PNG, TIFF or 24-bit BMP is not put back on the picture.** The file has the same pixels; in Brave each save
     brought noise into the picture, and left a step in the history that changed nothing. Formats that lose something still show it.
  3. **Ctrl+S on a file that was opened with the app counts as saved,** as Save As does: the browser never says more than
     "downloaded" (D-010).
  4. **Transparent selection (Just), as recorded in Paint:** what it leaves out stays on the picture until the selection is moved,
     changed or deleted; then its whole place is empty. Before, just selecting and pressing Escape erased that color.
     Copied with Ctrl and a drag, too: the original stays without what was left out, white around it (recorded 2026-12-26).
  5. Text in an open box is in the autosave, as part of the picture, and counts as unsaved.
  6. BMP files are read by the browser, as PNG is (D-034): `BmpDecoder` read six kinds of them wrong and is gone.
  7. Manage Storage offers no "Open" for a drawing that is open already: two windows would overwrite each other.
  8. The tool icons of the Win98 themes lost their editor's defaults (62 KB, no pixel different at 1x to 8x), so that the app stays
     under 2 MB.
- A review of all of it by three readers found 19 more: 18 fixed, each with a test that fails without the fix; one, the
  copy with Ctrl, is what Paint does (point 4). Worth knowing: a state of the history now says whether the picture was transparent, and whether a selection was still in its
  place; what a selection changes on the picture outside a step goes into the next one (`note_change`).
- Date: 2026-12-26.

## D-085 An open text box: only what is seen, only what changed
- Context (owner, 2026-12-26): a typed font size gave several steps of Undo, and a box with giant letters took a lot of memory
  (audit, `text.md` 6 and 9); find a big gain. Measured (`scripts/bench/text.mjs`): 8 letters of 1638 pt took 810 MB of GPU buffers.
  Each letter made all of the text anew, twice, laid out the page 5 times and loaded a picture of its own.
- Decision:
  1. **The box's canvas covers only its part over the picture** (nothing else of it was ever shown). It is filled when
     somebody draws the box (`draw_on()`), from the last loaded SVG, so moving the box needs no new one. The canvas is no longer in the page.
  2. **One SVG at a time.** Letters typed while it loads go into the next one together; before, each had its own, also
     those that were out of date.
  3. **Only the piece of text that changed is made anew** (`just-text-editor.js`): in the page its letters are replaced, for the
     SVG the markup of the others is kept. The selection is set after the box has its size: one layout less.
  4. **A size (or a font) typed in its field is one step of Undo** for as long as the focus stays there.
- Rejected: drawing the letters with `fillText()`, without the SVG. Quicker still, but it would need a layout of our own (wrapping,
  tabs, alignment, right-to-left text), and what is drawn must be what the editor shows.
- Date: 2026-12-26.

## D-086 Saving a PNG does not stop the app
- Context (owner, 2026-12-26): hunt for big gains, measured first. Of 27 things done to a 3000x2000 picture nearly all take one
  frame; one stands out: File > Save as PNG stops the app for 0.5 s, 1.4 s on a processor 3x slower (`scripts/bench/save-png.mjs`).
  UPNG.js packs the file on the page's own thread.
- Options: (a) the browser's own encoder: off the thread, but files get bigger, which is why upstream has UPNG.js;
  **(b) UPNG.js in a Worker, as the autosave does (chosen):** the same file, byte for byte.
- The Worker starts from a `blob:` address, so it is no reason for the browser to look for an update (D-083), gets a copy of the
  picture (0.1 ms; reading its pixels takes 0.1 s, so the Worker does that too), and ends with the file. Where it cannot start: on the page's thread as before, then the browser's encoder (D-048).
- For as long as it packs, closing the window asks first (the browser's own question): the Worker ends with the window, and the
  file would never come. Before, the frozen window waited by itself.
- Measured: standing still 466 -> 7 ms, on a slow processor 1407 -> 26 ms. The file is there as soon as before.
- BMP and TIFF stay as they are: 0.1 to 0.2 s, and half of that is reading the picture.
- Date: 2026-12-26.
- Amendment 1 (2026-12-28, the audit): **the same pixels, no longer the same bytes.** UPNG.js still finds the palette and the alpha, but the browser's own deflate
  packs (`CompressionStream`) instead of pako in JavaScript, with the PNG filter that packs best. Photos get 13 to 33 % smaller, flat drawings 5 to 7 %, gray ones 3 % bigger;
  the one bad case is a picture of up to 256 colors dithered all over (65 KB instead of 15). Without `CompressionStream`: pako, as before.

## D-087 A text box turns, as in Windows 11 Paint
- Context (owner, 2026-12-26): the round handle that shapes and selections have (D-081) is missing over a text box. Recorded in the
  VM the same day (`captures/vm/rec/text-turn/`).
- What Paint does: the handle is there as soon as the box is. While the box turns, its frame and handles stay visible and
  only the caret is hidden. Afterwards everything works at an angle: typing, the caret, wrapping, the text bar, moving. The status
  bar tells the box's own size. Ctrl+Z takes back letters, not the turning. On the picture the letters have smooth edges.
- Decision:
  1. The engine's text box gets an angle, and the browser does the rest: the box is turned with CSS, so the caret and selecting text
     work by themselves. The drawn text is the same SVG, drawn turned, always from its outlines: turning again and again loses nothing.
  2. Turned text keeps smooth edges (selections have hard ones, D-081, because Paint does it like that).
  3. **The first line stays where it is when the box grows** (another line, a bigger font): it turns around its middle,
     so the middle moves with it.
  4. Shift: steps of 15 degrees, as for shapes. A handle of the frame resizes it in its own direction; the side across stays.
  5. The Win98 interface has no such handle (D-031). A turned box that comes back there with Undo stays turned.
  6. **Pressed beside its middle the round handle does not jump** to the pointer: it counts how far the pointer goes around. Recorded:
     8 px beside the middle, then 1 px further, turn a small shape by 1.4 degrees (ours: 13). Also for shapes and selections.
- Date: 2026-12-26.

## D-088 Project News gets a header, and "Check for updates" comes back there
- Context (owner, 2026-12-26): the news window looks like a list of texts. It should impress as the welcome tour does: a big colorful
  icon, the version you have, a button that looks for a newer one. That is a better place for it than Settings had been (D-083
  Am. 1): here one sees the version anyway.
- Decision (Just only; the Win98 window stays as it is, D-031):
  1. **A header over the list, built as Windows Update in Windows 11:** a big megaphone, "JuStPaint X.Y.Z", what there is to say about
     updates, and "Check for updates". Behind it the colors of the welcome window.
  2. **Opening the news asks nobody anything** (measured at the server). If a new version is on the disk already, the header says so (the
     browser knows it without a request). Only the button asks our own server, once per click, for the same `sw.js` as the browser's own
     check. That one also comes when a document of the app is opened, or when the last one is over a day old: `PRIVACY.txt` says so now.
     A server that stays silent for 15 s counts as "Could not check".
  3. The sentences are those of D-083, which the owner knows. A new version still starts only after all windows are closed (D-007).
  4. **The versions are cards** with the date on the right, as in Settings; the emoji of a point stands in place of its bullet.
  5. The icon is "Megaphone Loud" of the Fluent UI System Icons' Color set (MIT, 2 KB): we have that source already (D-037), and no
     3D picture (30 KB and more) comes close to its size.
  6. Header and styles load with the first news window, not at the start (D-048).
- Date: 2026-12-26.

## D-089 The size limit: 3 MB instead of 2
- Context (owner, 2026-12-27): 2.2.0 is 1,993,462 B, so 6.5 KB are left of the promised 2 MB, and v2.5 and v3 are still to come. The
  owner proposed 2.5, 3 or 5 MB, with README and the tour to match.
- Options: (a) stay under 2 MB: every feature would have to push something else out; (b) 5 MB: Paint's package (436 MB) is then only
  87 times as big, and a limit nobody feels protects nothing; **(c) 3 MB (chosen; the number is open to the owner's word):** still
  145 times smaller, with room for about 1 MB.
- What the limit does not change: **a start loads no more than it needs.** What a phone, a layer or a rare window needs is loaded there
  (D-048, D-082), and start time, heap and memory are still measured before and after.
- The texts say what is true at each release, not the limit: "about 2 MB" once the app is over 2,000,000 B.
- Date: 2026-12-27. Confirmed by the owner the same day.

## D-090 v2.5: Just on a phone
- Context: a phone starts in the Win98 UI, because Just's toolbar is wider than its screen (D-067). The owner started v2.5 on 2026-12-27 and
  left the details open: everything here is open to the owner's QA. Windows 11 Paint has no phone version to copy: its look, names, icons and
  menus stay, only the places change.
- Options: (a) a UI of its own, a third family beside Win98 and Just: twice the code for every later feature; (b) only smaller controls in the
  same places: the toolbar stays out of the thumb's reach, the sliders stay over the picture; **(c) the same controls of Just in other
  places (chosen).** The folded groups of a narrow window (D-037) already are what a phone needs: one button, one list.
- Decision:
  1. **A phone** = the main pointer is a finger and the window is under 600 px wide or high (as in D-067). It starts in Just by the system setting. A
     theme chosen before stays, and the Win98 UI can still be chosen.
  2. **From top to bottom:** the menu row (File, Edit, View, Save, Undo, Redo, Settings), the picture, one row of options, the toolbar as one
     row of six buttons for the thumb. On its side the toolbar stands at the right edge, so that the picture keeps its height.
  3. **The options row always has the same height,** so the picture never jumps. What is in it depends on the tool: Size and Opacity; Tolerance;
     Crop, Cut, Copy, Paste, Delete and Select all for a selection; the text bar; else the zoom.
  4. **Lists open as sheets** over the toolbar, as wide as the screen, in rows of 48 px. A sheet closes after a choice. The button of a group shows
     the tool in use, that of Colors both colors.
  5. Not on a phone: Layers (a dummy then; in the toolbar since D-101), the status bar, "Automatically hide toolbar", Thumbnail, Exit, the keys beside the menu items. What's new is in
     Settings, with its dot on the gear.
  6. **Pinching zooms smoothly** around the fingers, as a touchpad does. Before: steps of 1.5.
  7. The screen keyboard makes the app smaller instead of covering it, so an open text box stays in sight.
  8. Code and styles of their own (`just-phone.js`, `just-phone.css`), loaded only on a phone: a computer pays nothing (D-048).
- Date: 2026-12-27.

## D-091 Open windows stay when the theme goes from Just to Classic or Modern
- Context (owner, 2026-12-27): with What's New or History open, a change to a Classic theme closed it. Before D-075 and D-088 both UIs had the
  same windows, so an open one just changed its look where it stood. He wants that back, with each UI's own version of the window.
- Decision: **a window that is open when the UI changes stays open, in the same place, as the other UI's version of it.** Both ways, also from
  Classic to Just. News keeps its window: only the header comes and goes. History is another window in each UI: the new one opens where the old
  one stood. Where the new one would reach over the edge, its title bar stays in reach (as after a resize).
- The focus stays where it was: the user is choosing a theme.
- Date: 2026-12-27.

## D-092 "System" in the Windows 98 UI keeps the look in use
- Context (owner, 2026-12-27): Extras > Themes > System always went to Modern Light or Dark (D-032), also from a Classic theme.
- Decision: **chosen in Classic Light or Dark it follows the system with those two, chosen in Modern Light or Dark with the Modern ones.** Two saved
  values, `system` (Modern, as before, so nobody's choice changes) and `classic-system`. The menu has one "System", gray while either is on. To
  change the look: pick Classic or Modern first, then System.
- Just stays as it is (owner): "Use system setting" there, and "Modern - follows the system setting" under Classic interface.
- Date: 2026-12-27.
- **Amendment 1 (owner, 2026-12-27):** under Classic interface it is **"Classic - follow the system setting"** now, instead of the Modern one: JS Paint
  started in Classic, and "System" keeps the look in use anyway. Who follows the system with Modern keeps it; from Modern Light or Dark, Extras >
  Themes > System still does that.

## D-093 Fingers on the picture: one draws, two move it, never both
- Context (an audit of the code for v2.5, 2026-12-27): the first of two fingers has already drawn, put a text down, closed a shape or zoomed in when
  the second one lands; upstream then takes the stroke back. A selection, a text box or a handle under the first finger jumped between the two,
  which is what happens with every screenshot that is pasted and fills the screen. Moving the view also marked a saved picture as changed.
- Options: (a) repair each of the places; **(b) decide first, act then (chosen):** in Just a finger waits up to 100 ms or 8 px for a second one. What
  it did meanwhile is played back in full, so no part of a stroke is lost. If a second finger comes, the engine never hears of either.
- If the second finger comes later, the stroke ends as before (Redo has it if it was longer than half a second), and so does the dragging.
- **A pen wins:** while it is down, fingers and palms do nothing; one that was there before ends. A finger that is lifted somewhere else no longer
  ends the stroke.
- Taken away by the system (the edge swipe of Android's Back): a stroke shorter than half a second goes, a longer one stays.
- Only in Just, and loaded only where there is a touch screen (`just-touch.js`). The Win98 UI keeps upstream's way (D-031).
- For a finger also: the round and square handles take 44 px, a polygon closes within 24 px of its start, a tap with the Text tool opens a text
  box, and on a phone a button stands for Shift (straight lines, squares, circles).
- Date: 2026-12-27.
- **Amendment 1 (owner, 2026-12-27):** a second finger that comes later took the stroke back, and it looked lost: Redo had it, but nobody looks there.
  Now **what is drawn stays, as a step that Undo takes back,** and the two fingers move the view. A shape stays open to changes, a polygon keeps its
  point, a selection stays where it was dragged. Taken back, as before, is only what was the start of a pinch: a stroke under 250 ms, a finger that lay
  still for under 500 ms, and the tools that leave nothing on the picture (Text, Magnifier, Color picker). A pen still takes a palm's stroke back.

## D-094 v3: how layers work inside
- Context: v3 brings the layers of the current Windows 11 Paint to Just. The engine has one canvas, named in 203 lines of 19 files. A plan with
  every place, the numbers and the risks was made first (2026-12-27); how Paint behaves was recorded in the VM (`JUST-INVENTORY.md` 10).
- Options:
  (a) a canvas in the page for every layer: every tool, handle and listener hangs on the one canvas, and each layer costs its canvas and its copy
      in the history (240 MB for 5 photos of 3000x2000);
  (b) the active layer is `main_canvas`, what lies under and over it are two more canvases (192 MB);
  **(c) the active layer is `main_canvas`, the others exist only as their snapshots in the history, and one more canvas has the whole picture,
      flattened (chosen; 168 MB):** the same canvas is what the screen shows, what is saved, printed, copied and stored.
- Decision (`layers.js`):
  1. A step of the history has `layers`: the list (each a snapshot and whether it is hidden), which one is active, and the background color. Null: a
     plain picture, and everything is as before. Lists and layers are never changed, only replaced, so steps share them, and `picture` of a step
     stays what it was: the active layer's.
  2. **The flattened picture is made anew only where it changed:** the difference of two snapshots is known from the parts they do not share.
  3. In a picture with layers nothing is painted white: the eraser, a hole and new room are see-through, and the background is a color of its own under all of it.
  4. **Choosing a layer is no step:** the current step gets another active layer. What is open (a selection, a text, a shape) is put down first, into
     the layer it was made on. Nothing else may change which layer is active.
  5. What changes the size of the picture does so with every layer, one after the other on `main_canvas`.
  6. An empty layer costs one pixel until something is drawn on it.
- The Win98 UI has no layers: it opens a flattened copy, and the drawing with its layers stays in Recent.
- Date: 2026-12-27.

## D-095 Layers in the Just UI
- Context: the facts are in `JUST-INVENTORY.md` 10. All of it is open to the owner's QA.
- Decision: the panel, the menus, the keys and the rules of what works on which layer are Paint's. Different, on purpose:
  1. **Choosing a layer is no step of Undo and keeps Redo** (D-094). Undo still brings back the layer a step was made on.
  2. **A plain picture stays a plain picture until its second layer:** it costs nothing more, and the eraser paints it white as before. Then it
     becomes the lowest layer. Of a drawing that was started here (not opened) what is purely white becomes see-through at that moment, over a white
     background: it looks the same, and the layer can be moved over others, as in Paint. An opened picture stays opaque, as there.
  3. **Nothing is lost silently.** The first time a drawing with layers is saved the app says that a file has them in one picture, and that the
     drawing with its layers stays in the app. The Win98 UI gets a flattened copy of its own and says so. JPEG gets white where there is no background.
  4. No limit, no names, no opacity of a layer, as there.
- Later: `.paint` files, which would open in Windows 11 Paint and the other way round. The format is known now, and small.
- Code of its own (`just/just-layers.js`), loaded when the panel is first opened or a drawing has layers (D-048).
- Date: 2026-12-27.
- **Amendment 1 (owner, 2026-12-27, after his QA of Q150-Q155):** Paint's panel appears at once; ours **comes in from the right edge while the picture
  glides to its new place**, and both go back the same way (250 ms in, 167 ms out, WinUI's curves as in D-054). Tiles glide when layers change places, and a
  new one fades in. Only `transform` and `opacity` move, the page is laid out once. A press on the picture ends the glide, so a line begins under the
  pointer. Off with Settings > Animations. **The eye** is crossed out only where a click hides ("Hide layer"), and open where it shows, as in Paint.
- **Amendment 2 (the audit before 3.0, 2026-12-27):** the app says "the drawing with its layers stays here" only once the storage really has it. If it
  cannot be stored (a full disk, blocked site data), a Classic theme asks first, and Cancel stays in Just. Ctrl+S into a file that has a name does
  not ask about flattening, as in Paint.
- **Amendment 3 (owner, 2026-12-27, `bug-layers-animation.webm`):** on its way out the panel went under the picture: gone at once, then a strip of it at the
  window's edge. It leaves over the picture now, together with the empty room around it. Every animation of Just was then held at both ends of its way and
  compared with the page at rest (`scripts/bench/animation-ends.mjs`): the first frame of a way out has to look like the open state. Also fixed: History
  lost its small pictures in that frame, the dimming behind the tour came and went at once, "Active layer hidden" left at once. Kept: what is below "App
  theme" in Settings moves when the list has gone, as WinUI's Expander does.

## D-096 The graphics memory is lost: start again from the autosave
- Context (the audit before 2.5.0, 2026-12-27; tried with a real crash of the GPU process): the canvas and every picture of the history live in the
  graphics card's memory. When it is lost - a computer that wakes up, a driver that restarts, Android that takes memory from an app in the
  background - all of them are blank. The app did not notice: the picture was gone, Undo gave blank pictures, and the next stroke put a nearly blank
  one over the good autosave. As old as JS Paint, but phones do it far more often.
- Options: (a) keep every picture in the computer's own memory: slower strokes, twice the memory; (b) load the autosave into the running app: brushes,
  cursors and previews are canvases too, and blank; **(c) store nothing from the browser's `contextlost` on, and reload as soon as it has a new canvas
  (chosen):** a blink, and the drawing is back as it was at most a second before. Undo starts anew, as after every start.
- Twice within 30 seconds: no reload, but a message, and the autosave stays.
- Both interfaces: it is a fix (D-031).
- Date: 2026-12-27.

## D-097 Just: the keys of Windows 11 Paint, 1:1
- Context (owner, 2026-12-27): "as far as possible 1:1"; the Win98 UI keeps the Windows 98 keys. Every key was pressed in Paint 11.2609.441.0 in the VM
  and compared with ours; the list is in `JUST-INVENTORY.md` 6.
- Decision, all of it only in Just:
  1. **Tools:** S, I and Z besides P, B, T, E. A second S goes from Rectangle to Free-form and back, a second I or Z to the tool before.
  2. **Ctrl+"+" and Ctrl+"-" on the main keyboard zoom**; the numpad's change the size, and double or halve a selection. (D-037 had the size for both.
     "+" and "-" alone still change the size: a laptop may have no numpad.)
  3. **Escape takes back** a selection with all that was done to it (moved, resized, turned, stamped, pasted), and an open text. It put both down.
     Different on purpose: **Ctrl+Y brings it back**, where Paint has lost it.
  4. **Ctrl+C and Ctrl+X with nothing selected** take the whole picture, or the active layer; also with an open shape, as there. Never by accident: a key
     that is held cuts once, a hidden layer is left alone (Paint empties it), so is a curve or polygon that is not finished.
  5. **In an open text** Ctrl+S, F12, Ctrl+N, O, W, G, F11 and Ctrl+Shift+N work (an exception to D-039); Ctrl+L, E, R align, Ctrl+Shift+">" and "<"
     make the letters bigger and smaller, Ctrl+Space puts the text down.
  6. **Selection and open shape:** Alt+arrows resize by 10 px, Ctrl+Alt+arrows by 1; Space puts them down; Shift at a corner handle keeps the proportions.
  7. **The Pencil with Shift** draws a straight line, level, upright or at 45 degrees. The direction is that of the first 4 px, as there.
  8. The layers' keys work before the panel was ever opened. Ctrl+Shift with A, E, F, O, R, W does nothing.
- Kept, though Paint has nothing there: Enter and Backspace on a selection, F4, Ctrl+Shift+Z, Ctrl+Shift+Y, Ctrl+F, rotating with Ctrl+"[" "]" "," ".".
- Not done: the letters over the toolbar after Alt, and Tab through a selection's handles (both bigger; the owner decides). Paint moves the mouse pointer with
  the arrows, which a page cannot. The steps of zoom keys and buttons stay ours (Paint: 10 points; the owner found them too slow, D-061).
- Date: 2026-12-27.

## D-098 Paint project files (.paint), 3.1
- Context: Windows 11 Paint keeps layers in `.paint` files; until now a drawing with layers left JuStPaint only as one picture. The format was read from
  files made in the VM: a HEIF with one deflated picture for each layer. The owner's OK: 2026-12-27. Remove background becomes 3.2.
- Checked in the VM (Paint 11.2609.441.0): all 48 of its files read pixel by pixel; it opens ours (1 to 12 layers, half see-through, 5000 x 4000), and gives
  them back the same after an edit, but for the rounding of half see-through colors by 1.
- Decision:
  1. **File > Save as project (Ctrl+Shift+S)**, where Paint has it. In a drawing from a project Ctrl+S and F12 save a project, too (checked: so does Paint).
     "Save as flattened image?" has Paint's third button, "Save as project file".
  2. **Opened** with File > Open, dropped on the window, or "Open with" (`file_handlers`; an installed app learns that with its update). Known by what is in
     the file, not by its name.
  3. **Which layers were hidden, and which was active: a note of our own** in the file (a `uuid` box). Paint has no place for it: it skips the note, shows
     every layer, and leaves the note out when it saves, so the note never is out of date. (The other option: nothing, exactly as Paint. Owner: the note.)
  4. **The Win98 UI** opens a project as one picture and saves none: it has no layers.
  5. No library: the browser packs and unpacks (`CompressionStream`), three layers at once in Workers, so the window does not stand still. The code
     (`paint-codec.js`) loads with the first project.
- Limits against hostile files: every size is checked before anything is unpacked, a layer stops at the size it claims, at most 1000 layers and
  4 GB of pixels (empty layers do not count). The same is checked before saving: what is saved opens again.
- Not done: on a phone File > Open shows the gallery (D-090), which has no projects; "Import to canvas" takes pictures only.
- Date: 2026-12-27.
- **Amendment 1 (2026-12-28), from the audit and the review before 3.1.0:** a list in the file ends with its box (a file of 280 KB, whose lists went on in
  the boxes after them, took 1.6 s of the main thread, one of a few MB minutes). Ctrl+S in a picture with a file handle ("Open with") asks about flattening, too.

## D-099 What's New in Just: the window of Windows 11 Paint, a picture for each version
- Context (owner, 2026-12-28): we may go further from JS Paint where the goal is Windows 11 Paint. Its What's new is bigger: on the left a list, on the
  right a card with a picture on top and the text under it. Ours: all versions on the left, each with its date, and pictures of what was new in that
  version, not the About window every time. Looked at in the VM (Paint 11.2609): 899 x 619, list 312, card 548 x 520, picture 548 x 308 (16:9),
  the chosen entry gray with a blue bar, the cards slide sideways.
- Decision (Just only; the Win98 window stays the plain list, D-031):
  1. **Two columns** in Paint's sizes. Left: the versions with name and date, under them the update box of D-088 (which version you have, "Check for
     updates"). Right: the card of the chosen version. On a phone the versions are a row to swipe over the card.
  2. **The entries stay in `index.html`**, one source for both interfaces. The names in the headings are those of the GitHub releases.
  3. **A picture for each version** (`images/news/<version>.webp`), taken in that very version by a script (`scripts/news-shots.mjs`): an ordinary
     screenshot of the whole window, with the feature drawn or the pointer on it, and the owner's logo on the canvas where the feature is not what is
     drawn. 1.0.0 keeps About. Rejected by the owner: a colored background, tilted and cut windows, as in Paint ("AI slop"). The GitHub releases have
     the same pictures, there in light and dark; in the app one picture serves both themes (two would be twice the bytes: 117 KB for the eleven).
  4. **A start pays nothing:** a picture loads when its version is chosen; code and styles load with the first window (D-048). All are in the precache: the app
     works offline.
  5. Dates are DD.MM.YYYY (owner).
- Amends D-088: points 1 and 4 (the big header over a list of cards) are gone; 2, 3, 5 and 6 stay.
- Date: 2026-12-28.
- Amendment 1 (2026-12-28, owner): 1.0.0 is named **"Just Paint!"** (it was "First version"; its GitHub release keeps the full "JS Paint without the
  Pain. Just Paint!"). **1.0.0 is dated 10.12.2026**, the day it was made: it had all its features and the number by 16:51 that day; the four fixes of the
  audit and the tag came after midnight (02:30). 1.5.0 keeps 11.12.2026: all of its code was written that morning (04:33-04:52), the tag is from 14:13.
  2.1.0 gets a point of its own for the soft edges of the Brush.

## D-100 Just: the open shape tries on what the pointer rests on
- Context (owner, 2026-12-28): in Windows 11 Paint the open shape shows an outline or a fill as soon as the pointer is over its entry in the list.
  Checked in the VM: also a size, and a color of the toolbar; at once, with no delay; the entry left or the list closed: the shape as it was. Not with
  the keyboard, and not for a text box.
- Decision: the same. **Only the view shows it**, the picture never has it: the autosave, Undo, saving and printing need to know nothing about it (as D-072
  wants). Drawn at most once a frame, for the entry the pointer is on then. A finger has nothing to rest on: a tap chooses, as before.
- Date: 2026-12-28.

## D-101 Phone: a text box for fingers, Layers in the toolbar
- Context (owner's video, 2026-12-28): of 25 presses on the frame of a text box two worked. The cause: Chromium gives a finger near a text field that field as its
  target, up to 10 px and more away; and the text lay over the handles. Also: the text bar stood over Settings, and there was no Layers button.
- Decision: the app looks itself what is under the finger. **A drag anywhere in the box moves it, a tap puts the caret there, a long press selects**, as
  text boxes in other touch apps; with the mouse nothing changes. Settings hides everything around the picture. **Layers is the seventh button** of the
  toolbar at the bottom (D-090 left it out while it was a dummy).
- **The height in Brave with the address bar at the bottom** (measured on the owner's phone, Android, Brave with Chromium 159): a page whose address was typed gets 823 px
  instead of 808, for good, and `innerHeight`, `visualViewport`, `100%` and `100dvh` all say so; opened from a link it is right. `navigator.virtualKeyboard.overlaysContent`
  on and off again makes the browser count anew, but only after the keyboard of the address bar has gone (0.3 s after the last `resize`: 6 of 6 starts).
  Did nothing: `viewport-fit=cover` and back. Rejected: 15 px of empty room for everybody.
- Date: 2026-12-28.

## D-102 Ctrl+S writes into the opened file
- Context (owner, 2026-12-28): Ctrl+S should overwrite the file, as Windows 11 Paint does, not download a new copy. Upstream's code for that has been off since
  1.0.0 (D-010, D-033).
- What browsers allow (tried 2026-12-28):

  | | File > Open | Save as | A file from the file manager ("Open with", installed app) |
  |---|---|---|---|
  | Chrome, Edge | can be overwritten | the system's own window | can be overwritten |
  | Brave 1.x as it comes | a copy, no way back to the file | a download | **can be overwritten**, the browser asks once (tried in Brave Origin 159) |
  | Firefox, Safari | a copy | a download | - |

- Decision:
  1. **No setting and no flag: what the browser has is used**, for each drawing by itself: with a file behind it Ctrl+S writes there, without one it is Save as.
  2. The browser asks once for each file whether the app may change it. No question of our own before that (upstream had one). Refused: Save as.
  3. **Save as in Just is the system's window** where there is one, with the name and the formats, as in Paint; the extension in the name decides the format. Elsewhere,
     on a phone and in the Win98 UI our own window and a download, as now (D-031).
  4. A drawing keeps its file over a reload and in File > Recent.
  5. The questions about layers (D-095) and about formats that lose something come before the file is touched. The browser writes into a copy and swaps it at the end: a
     failure leaves the old file whole.
- Date: 2026-12-28.
- Amendment 1 (2026-12-28, while it was built):
  - **One question of ours after all: when the file has changed since it was opened** (another program or window, or an older copy from File > Recent): Save as, Overwrite
    or Cancel. Paint overwrites. What was saved there since would be gone without a word; it never comes otherwise.
  - A file that is gone, is read-only or may not be changed: said so, with Save as beside it. A format the browser cannot write (GIF, SVG, an icon): Save as, PNG first.
  - In the system's window bitmaps are always 24-bit: it does not tell which kind was chosen, only the name.
  - Tried with real files in Brave Origin 159, installed: asked once ("Save changes"), and not again, also after a reload.
- Amendment 2 (2026-12-28, the review before 3.2.0), so that Save never takes more from a file than what was drawn over:
  - **A file with more in it than the one picture the app shows is not written over:** a TIFF with pages, an animated PNG or WebP, a camera's raw file (a TIFF
    by its first bytes, another extension). It said nothing, and the other pages were gone. Now a message when it is opened, and Save is Save as.
  - The graphics memory is lost (D-096): Save no longer writes the blank canvas into the file. The drawing opened again has its file.
  - Save as while Ctrl+S still writes: the drawing goes with the later one. An answer in a message about one drawing does nothing to another one.
  - Point 5 is not true for a file **replaced in the system's window**: Chromium empties it when it is chosen. What we know beforehand (a project over its
    limits) is checked before the window opens.

## D-103 Donate goes to GitHub Sponsors
- Context: Donate has been "coming soon" since D-038. The owner (2026-12-28) has a page on GitHub Sponsors that is ready, and leaves the choice between it and
  a page for tips (Ko-fi, buycoffee.to, Patronite) to us.
- Options (checked 2026-12-28): **GitHub Sponsors (chosen):** takes no fee from sponsors with a personal account, once or monthly; a card only (no PayPal since
  2023, no BLIK), and an account on GitHub. Ko-fi: PayPal and cards, no account, no fee on tips; Przelewy24 with a Polish account, BLIK not confirmed.
  buycoffee.to: BLIK and Polish transfers, 10 % of a single tip, paid out in Poland only.
- Decision: GitHub Sponsors now: it is where the project lives, and the page exists. One address in three places: About (Win98), Settings > About, and the
  first page of the welcome window, there on the left (Donate, GitHub, Privacy Policy). A second way to pay (Ko-fi for PayPal) can come later, when somebody asks for it.
- Date: 2026-12-28.
- **Amendment 1 (owner, 2026-12-28):** also Extras > 💵 Donate, the last item, where JS Paint has it.

## D-104 The start in the welcome window: two parts of a bar
- Context (owner, 2026-12-28): the number that counts is the start with the browser running already, as it is for most people most of the time. The
  bar should show that one, and go on in a lighter color to the start with no browser running. Until now: a start with nothing cached (304 against 543 ms).
- Decision: both numbers for both apps, taken by one script with one clock (`scripts/bench/closed-start.mjs`, `MEASURE.md` 3.19): JuStPaint 92 and 487 ms,
  JS Paint 1.1.0 308 and 898 ms. **Not the 131 ms of 3.17:** that script has more of its own in the page, and JS Paint was never measured with it.
- The line over the bars says what the lighter part is.
- Date: 2026-12-28.

## D-105 Remove background: one click that decides by itself (3.3)
- Context: D-062 wanted a small algorithm without a model. The plan had (A) one click as in Windows 11 Paint, which left the white inside of letters, or
  (B) a flyout with Tolerance and "Also inside closed shapes", which took the white page out of an icon. The owner (2026-12-28): A, if the algorithm looks at the
  picture first and chooses both by itself.
- Decision: **A, no options.** Under Crop, in the canvas's menu over Rotate, on a phone beside Crop. The selection, or without one the active layer; one Undo step.
  Only in Just (D-031). Loaded with the first click.
- **How:** the most frequent color of the rim is the background, with what it goes over to (a gradient) and what is on all four sides (a checkered pattern); not any
  frequent color, or a person whom the lower edge cuts off loses the body. A fill goes inwards from there, and the background's color goes along with it, so that a
  gradient or a soft shadow goes too; the pixels between background and object become partly transparent and get the object's own color.
- **Tolerance:** from how uneven the rim is. Even (a drawing, a screenshot): 3.5 % and a color that follows fast; noisy (a photo): up to 12 % and slowly. Measured on 131
  pictures with a known answer on seven backgrounds: 18 to 58 % of the errors of a fixed 12 % (`MEASURE.md` 3.20).
- **Closed parts, each for itself:** another color than white or black in there is background. White or black: is the shape around it of one ink (a letter, a line
  icon, a ring)? A hole. Of more colors (a drawing)? It stays, but for loose ones like glasses. One ink, but a wide sheet with a thin outline (a sign, a table, a house
  drawn with the pencil), or a mark on a solid badge? It stays, with all that is on it. Thresholds from 6000 closed parts of letters in 69 fonts, emoji and icons.
- **See-through already:** what is transparent from the edge on is not looked at. A piece of any other shape than a box (turned, or a pasted lasso) needs one color
  nearly all around, and more of it than a drawing's outline has. Twice in a row does nothing: the color around an object that was cut out is its own.
- Rejected: one switch for the whole picture (a page with an "o" beside it needs both); its own rule for shadows (no better than the fast color).
- **In the window's thread, with a wait cursor** (as D-063: a Worker gives the result later and needs the picture locked): 1920x1080 0.2 to 0.5 s, 12 megapixels
  1.1 to 1.5 s, a page full of small text of that size 3 s (i5-8250U, `MEASURE.md` 3.20).
- Known limits: hair, a busy photo, an object in the background's color without an outline, a pale thing that its own shadow touches, the handle of a mug in one
  color, an (R) in a circle (built like a sign). Select that part and click again.
- Pixels that were read are not written back (D-035): the background is cut out with a mask, only the rim gets new colors.
- Date: 2026-12-28.
- Amendment 1 (2026-12-31, review before 3.3.0): "twice in a row does nothing" holds for one layer. Choosing another layer is no step, so the layer that
  a step cut out is kept beside it; the second layer was refused.
