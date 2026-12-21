<p align="center">
  <img src="app/images/icons/128x128.png" width="96" height="96" alt="JuStPaint icon">
</p>

<h1 align="center">JuStPaint</h1>

<p align="center">
  JSt - JS Paint without the Pain: the Paint workflow you know, on every system and phone. Light, offline, no telemetry, no Copilot.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue"></a>
  <a href="#install"><img alt="Offline PWA" src="https://img.shields.io/badge/PWA-works_offline-5a2ca0"></a>
  <a href="#privacy"><img alt="Telemetry: none" src="https://img.shields.io/badge/telemetry-none-2ea44f"></a>
  <a href="#compared-with"><img alt="AI features: none" src="https://img.shields.io/badge/AI_features-none-2ea44f"></a>
</p>

<p align="center">
  <a href="https://wszystkoinic.github.io/JuStPaint/"><b>Open JuStPaint</b></a>
  <br>
  <sub>Runs in your browser, installs from there - no store, no account.</sub>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#what-justpaint-does-not-do">Limits</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#performance">Performance</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#build--test">Build</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/win98-dark.webp">
    <img src="docs/images/win98-classic.webp" width="800" alt="JuStPaint with its default Windows 98 style interface: the tool box on the left, the color box at the bottom and a picture of a house on the canvas">
  </picture>
  <br><sub>The default Windows 98 style interface, Classic Light (Classic Dark if GitHub is dark).</sub>
</p>

> [!NOTE]
> A Windows 11 style interface, **Just**, is in the works - see
> [Just (preview)](#just-preview). JuStPaint starts with the complete,
> stable Windows 98 style interface, as JS Paint does.

> [!IMPORTANT]
> The only official copy is **<https://wszystkoinic.github.io/JuStPaint/>**
> (and copies you host yourself). JuStPaint is free and needs no account. A
> copy on another site may be modified: its privacy promises are not ours.

## Why JuStPaint

- **One Paint everywhere.** Runs in any modern Chromium browser on Linux,
  Windows, macOS, ChromeOS and Android. Tested regularly on Linux and
  Android (Brave); other Chromium browsers should work the same.
- **Installs from a link.** No store, no installer, no account: open the
  page, click Install. 2.4 MB in total.
- **100 % offline after install.** The whole app is stored on your device;
  starting it, drawing and saving need no network.
- **Updates itself, quietly.** A new version downloads in the background and
  is used from the next launch - never in the middle of your work.
- **No telemetry, no accounts, no AI.** The app talks to nothing but the
  site it was installed from. No analytics, no sign-in, no cloud, no
  generative AI. Not "we promise not to": the browser itself blocks any
  other connection (a strict Content Security Policy), and every test
  fails if a request leaves the app's site.
- **No bloat.** Paint's tools, menus and dialogs, and nothing that is not
  Paint.
- **Open source** under GPL-3.0-or-later.

## Install

Open **<https://wszystkoinic.github.io/JuStPaint/>**, then:

| Where | How |
|---|---|
| Chrome, Edge, Brave on Windows, Linux, macOS, ChromeOS | The install icon in the address bar, or the browser menu's install item |
| Android: Brave, Chrome | Menu > **Install app** (or **Add to Home screen**) |
| macOS: Safari 17 or newer [untested] | **File > Add to Dock** |
| iPhone, iPad: Safari [untested] | **Share > Add to Home Screen** |
| Firefox and other browsers [untested] | Use it in a normal tab and bookmark it |

Tested regularly: Brave on Linux and Android. Other Chromium browsers
should work the same.

A Service Worker needs `https://` or `localhost`: opening `index.html`
from disk (`file://`) does not work.

Installed on Linux, JuStPaint also shows up in the file manager's
**Open With** menu for PNG, JPEG, GIF, BMP, WebP and TIFF files.

### Your own copy

Copy the `app/` folder to any static web server, over HTTPS or on
`localhost` - nothing to build. To try it on one computer, with Python:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory app
```

then open `http://127.0.0.1:8000/` and install it. Keep the same address
later: browser storage, the installed app and your autosaves belong to that
address (host and port). Serve `sw.js` with `Cache-Control: no-cache`, so
browsers see new versions quickly.

### Updates

A new version downloads in the background and is used from the **next
launch**: an open window never changes under you. **Extras > Project News**
tells you what changed.

## Features

- **Paint's tools:** free-form and rectangle select, eraser, fill, pick
  color, magnifier, pencil, brush, airbrush, text, line, curve, rectangle,
  polygon, ellipse, rounded rectangle.
- **Image menu:** flip and rotate (any angle), stretch and skew, invert
  colors, attributes, clear image.
- **Files:** opens PNG, JPEG, GIF, BMP, WebP and TIFF; saves PNG, JPEG,
  BMP (monochrome to 24-bit), WebP and TIFF. Paste a screenshot with
  Ctrl+V, or drag and drop a file.
- **Colors:** Edit Colors, and Get Colors / Save Colors for palette files.
  The Just interface keeps your custom colors after you close it (Windows
  11 Paint forgets them).
- **Undo without limit,** plus **Edit > History**, which goes back to any
  earlier state, even one Undo cannot reach.
- **Autosave:** every picture you open, paste or draw is kept on your
  device. **File > Manage Storage** shows and deletes these copies.
- **Themes:** Classic and Modern, light and dark, or "System", which
  follows your system's light or dark setting. With the Just interface:
  Just Light and Just Dark (preview).
- **Languages:** English and Polish.
- **Zoom:** Ctrl+mouse wheel or touchpad pinch zooms at the pointer.
- **Print** prints only the picture.
- **Keyboard:** in the installed app the menus use the real Windows 98
  shortcuts (Ctrl+N, Ctrl+W, Ctrl+PgUp...); in a browser tab, where the
  browser keeps those keys, the menus show the alternatives.

### Brave: fingerprinting protection

Brave's fingerprinting protection changes a few pixels each time a page
reads a picture back from a canvas. In a paint app that would add faint
noise to your image on every autosave, File > Save and Undo, and makes big
images slower. JuStPaint detects it: at every start it draws a small gray
square in memory and reads it back. If the pixels come back changed, a
**Fingerprinting Protection** message explains what happens and how to
allow the app's site in Brave Shields (this also covers the installed
app). **OK** shows it again at the next start; **Don't show again** stops
it. The check stays on your device. Opening a PNG reads no pixels back at
all, so a picture you only open and look at stays exact.

### Brave: saving over the original file

Brave ships without the File System Access API, so **File > Save**
downloads a new file instead of overwriting the one you opened. Either
turn on Brave settings > Downloads > **Ask where to save each file before
downloading** (you pick the folder and name, and can overwrite the
original), or enable `brave://flags/#file-system-access-api` (Save then
overwrites the opened file directly). The app works fully without either.

## Just (preview)

> [!WARNING]
> **The Windows 11 style interface ("Just") is a work in progress.** It may
> be unstable, and some features may not work yet or may be missing.

To try Just (desktop browsers only; on Android it cannot be turned on):

1. Open JuStPaint, press **F12** (or **Ctrl+Shift+I**) and open the
   **Console** tab.
2. Type `localStorage["jspaint dev just"] = "true"` and press **Enter**.
3. Reload (**F5**), then choose **Extras > Themes > Just Light** (or Just
   Dark).

To go back: **Settings** (the gear) > **Classic interface** > Classic
Light (or another classic theme). To hide Just again: in the Console
`delete localStorage["jspaint dev just"]`, then reload.

In Just the Size slider also sets the thickness of lines and shapes,
1-248 px, and shows the size in px while it moves. In Windows 11 Paint
11.2609.441.0, shapes have only the 1, 3, 5 and 8 px list: Ctrl+"+" makes
the outline thicker, but the list keeps showing the old value.

<p align="center">
  <img src="docs/images/just-light.webp" width="390" alt="JuStPaint with the Just interface, light theme (preview)">
  <img src="docs/images/just-dark.webp" width="390" alt="JuStPaint with the Just interface, dark theme (preview)">
  <br><sub>Just Light and Just Dark - <b>preview</b>, work in progress.</sub>
</p>

## What JuStPaint does not do

Better to know before you start:

- **No layers yet.** Paint's single canvas, as in JS Paint; layers are
  planned for v3 ([Roadmap](#roadmap)).
- **No phone interface yet.** On a phone you get the desktop interface,
  with touch; a touch interface for phones is planned for v2.5.
- **No sync, no cloud.** Your pictures and autosaves stay in one browser
  on one device. Moving them means saving files (see [FAQ](#faq)).
- **Not from disk.** Opening `index.html` as a file (`file://`) does not
  work; it needs `https://` or `localhost`.
- **Tested only in Chromium browsers.** Firefox and Safari are untested,
  and Firefox cannot install it as an app.
- **Removed from JS Paint 1.1.0:** multi-user (Firebase), Imgur upload,
  Load From URL, Render History As GIF, PDF import, Help Topics, speech
  recognition, head tracker, dwell clicker, the Winter, Occult and
  Bubblegum themes, the easter eggs, and 24 of the 26 languages (English
  and Polish stay). See [From JS Paint to JuStPaint](#from-js-paint-to-justpaint).
- **In Brave, File > Save does not overwrite the original** unless you
  change a setting ([how](#brave-saving-over-the-original-file)).
- **Just is a preview** and cannot be turned on on Android.

## Privacy

JuStPaint never sends your pictures, or anything else, anywhere. The full
policy: [`app/PRIVACY.txt`](app/PRIVACY.txt) (in the app: Help > About
Paint > Privacy Policy).

- **What stays on your device:** autosaves of your pictures, your settings
  and the app's own files, in the browser's storage for the app's address.
  The app asks the browser to keep this storage, so it is not deleted when
  disk space runs low. **File > Manage Storage** deletes autosaves;
  clearing the browser's site data for the app's address deletes
  everything.
- **GitHub Pages:** the public copy at `wszystkoinic.github.io` is served
  by GitHub (Microsoft). Like any web server, GitHub receives your IP
  address, your browser's user agent and the usual request headers with
  each request: the app's files (at the first start and when a new version
  is out) and the update check (`sw.js`, each time you start the app while
  online). GitHub says it logs and stores the IP address of GitHub Pages
  visitors for security purposes
  ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)).
  The app says so once, on the first launch. To avoid it, host
  [your own copy](#your-own-copy) on any static web server, over HTTPS or
  on localhost.
- **Content Security Policy** in `index.html`: scripts, styles, fonts,
  images and connections only from the app's own origin (plus `data:` and
  `blob:` for your images); no inline scripts, no forms, no frames. The
  browser enforces it, whatever the code asks for.
- **Tests:** every Playwright test fails if any request leaves the origin,
  and a test checks the CSP itself.
- **No remote code:** no CDNs, analytics, error reporting or remote fonts.
  The libraries in `app/lib/` are local copies, checked against the OSV
  vulnerability database at each audit (none known in 1.7.0).
- **External links** (About, Send feedback) open only on a click, in a new
  tab, without a referrer.
- **Malformed files:** a fuzz test feeds truncated and corrupted PNG, BMP,
  JPEG, WebP, TIFF and palette files to the decoders; none may hang the tab
  or throw an uncaught error.
- **Service Worker:** handles only same-origin GET requests and serves the
  app from one versioned cache.

Found a security problem? Please report it privately through the
repository's **Security** tab (Report a vulnerability), not in a public
issue. Anything else: [issues](https://github.com/WszystkoiNic/JuStPaint/issues).

## Compared with

|  | JuStPaint | [JS Paint](https://github.com/1j01/jspaint) 1.1.0 | Windows 11 Paint |
|---|---|---|---|
| Telemetry and network | None: only the site it was installed from (app files, update check) | "Doesn't track you"; Imgur upload, multi-user (Firebase), image search and image fetching go through third-party services [^jsp] | Its AI features use Microsoft cloud services for safety checks [^ms-ai] |
| Account needed | No | No | Microsoft account sign-in for the Copilot+ PC features [^ms-ai] |
| Generative AI | None | None | On Copilot+ PCs: Cocreator, Sticker generator, Object Select; on Snapdragon Copilot+ PCs also Generative fill [^ms-ai] |
| Layers | Planned (v3) | No | Yes [^ms-layers] |
| License | GPL-3.0-or-later, open source | MIT, open source | Proprietary, from the [Microsoft Store](https://apps.microsoft.com/detail/9pcfs5b6t72h) |

[^jsp]: JS Paint [privacy policy](https://jspaint.app/privacy.html).
[^ms-ai]: Microsoft Support, [Use Copilot+ PC features in Paint](https://support.microsoft.com/en-us/windows/ai/ai-apps/use-copilot-pc-features-in-paint).
[^ms-layers]: Windows Insider Blog, [Paint app update adding support for layers and transparency](https://blogs.windows.com/windows-insider/2023/09/18/paint-app-update-adding-support-for-layers-and-transparency-begins-rolling-out-to-windows-insiders/) (2023-09-18).

## Performance

Only measured numbers, with the method in
[`docs/MEASURE.md`](docs/MEASURE.md).

- **Size:** 2.4 MB installed - everything the Service Worker stores on the
  device (2,441,256 bytes, 177 files; JuStPaint 1.7.0, 2026-12-20).

JuStPaint 1.7.0 next to JS Paint 1.1.0. Medians of 20 starts and 4
memory readings; the method and the ranges are in
[`docs/MEASURE.md`](docs/MEASURE.md#3-start-memory-and-network-development-machine).

|  | JS Paint 1.1.0 | JuStPaint 1.7.0, Windows 98 interface | JuStPaint 1.7.0, Just interface (preview) |
|---|---|---|---|
| Start, nothing cached | 525 ms | 351 ms | 317 ms |
| Start, installed app | - (no Service Worker) | 217 ms | 164 ms |
| Renderer memory (PSS) | 151 MiB | 127 MiB | 112 MiB |
| JS heap after 50 strokes | 5.5 MiB | 4.5 MiB | 4.5 MiB |
| Received at start (local server, no compression) | 4.1 MB in 113 requests, plus 23 requests to other sites (blocked) | 1.0 MB in 61 requests | 1.2 MB in 70 requests |

<details>
<summary>Measurement conditions</summary>

Intel i5-8250U, 16 GB, Linux, on AC power; Brave Origin 159, headless, a
fresh profile for each run; a local server on the loopback address
(127.0.0.1), no compression; browser cache off for the start with nothing
cached; measured 2026-12-20; JuStPaint 1.7.0 before its release. JS Paint
1.1.0 is the release JuStPaint is based on, unmodified
(`ref/jspaint-1.1.0` in `docs/MEASURE.md`); its 23 requests to other sites
were blocked by the network guard, so they are not part of its start time.

The Just code loads only when Just is on. The Windows 98 interface code
loads in both cases (with Just on, its windows are not built), and every
installed copy stores both interfaces.

</details>

Memory, CPU and start time next to Windows 11 Paint follow after
measurements in a Windows 11 virtual machine.

## FAQ

**Where are my pictures?** In your browser's storage for the app's
address, on this device only. **File > Manage Storage** lists every
autosave, newest first.

**How do I back up a picture, or move it to another device?** Save it as
a file: **File > Save** (or **Save As**). For an older autosave: **File >
Manage Storage**, **Open** it, then **File > Save**.

**What deletes my autosaves?** **Remove** in Manage Storage, or clearing
the browser's site data for the app's address. Uninstalling may delete
them too, if the browser offers to clear the app's data and you accept.
Save anything you want to keep as a file first.

**How do I uninstall it?** Like the browser's other installed apps: on a
computer, in the app window's menu (or the browser's apps page); on
Android, long-press the icon.

**Does it work on an iPhone or iPad?** Untested. Safari can add it to the
Home Screen (**Share > Add to Home Screen**); use it from there, because
Safari may clear the storage of websites you have not opened for a while.

**Does it work without the internet?** Yes, after the first start: the
whole app is stored on your device. Online, it only checks for a new
version.

**Why does Brave show a "Fingerprinting Protection" message?** Brave's
protection would add faint noise to your picture; the message says how to
allow the app in Brave Shields. See
[Brave: fingerprinting protection](#brave-fingerprinting-protection).

## Roadmap

From [`docs/SPEC.md`](docs/SPEC.md) (section 12), in this order:

- **v2.0 - Just:** finish the Windows 11 style interface; then it becomes
  the default.
- **v2.1 - Windows 11 Paint drawing features:** new brush types, more
  shapes, outline and fill styles, opacity, smooth edges.
- **v2.5 - mobile:** a touch interface for phones.
- **v3 - layers.**

No dates: each version comes when it is done and tested.

## From JS Paint to JuStPaint

JuStPaint is [JS Paint](https://github.com/1j01/jspaint) 1.1.0, cut down to
Paint itself and made to work offline. Every change is in
[`CHANGELOG.md`](CHANGELOG.md).

<details>
<summary>Version history</summary>

- **1.0.0 (2026-12-11): only Paint is left.** Removed: multi-user
  (Firebase), Imgur upload, speech recognition, head tracker, dwell clicker
  and the other extras; the Winter, Occult and Bubblegum themes and the
  seasonal theme overrides; the easter eggs; 24 of the 26 languages
  (English and Polish stay); PDF import; Help Topics; the desktop
  (Electron) build; every request to an outside service. The JS Paint
  1.1.0 release folder takes 56.8 MB in 3042 files on disk (that is the
  folder, not what jspaint.app downloads); the `app/` folder of JuStPaint
  1.0.0 takes 2.4 MB in 153 files, and no request leaves the app's origin.
  The price: Load From URL, Render History As GIF and the other extras are
  gone.
- **1.5.0 and 1.6.0 (2026-12-11 and 2026-12-12): fixes and speed.** Bug
  fixes, a "System" theme that follows the system's light or dark setting,
  Ctrl+wheel zoom at the pointer. Against JuStPaint 1.5.0 (measured
  2026-12-12 on the same machine as the table in
  [Performance](#performance)): a 3840x2160 PNG opens in 167 ms instead of
  647 ms, a start with nothing cached takes about 20 % less time (420 ms
  instead of 528 ms), and the renderer uses about 10 MiB less memory
  (152.9 MiB instead of 162.6 MiB).
- **1.7.0 (unreleased): workflow.** Just, a Windows 11 style interface
  ([preview](#just-preview)), with a Size slider that also sets the
  thickness of lines and shapes.

</details>

## Why I made this

[TODO]

## Built with

- [JS Paint](https://github.com/1j01/jspaint) 1.1.0 by Isaiah Odhner (MIT,
  [`app/LICENSE.txt`](app/LICENSE.txt)), the base of JuStPaint. Thank you,
  Isaiah, and all JS Paint contributors.
- Claude Code with Anthropic's Claude Opus models wrote the code; WiN
  decided what the app should be, reviewed the work and tested every
  version by hand.
- Vanilla JavaScript, HTML and CSS: no framework, no build step.
- License: our changes are GPL-3.0-or-later ([`LICENSE`](LICENSE)); the
  libraries in `app/lib/` keep their own licenses
  ([`app/THIRD-PARTY-NOTICES.txt`](app/THIRD-PARTY-NOTICES.txt)); details
  in [`NOTICE`](NOTICE).
- JuStPaint is not affiliated with or endorsed by Microsoft. Windows and
  Paint are trademarks of Microsoft Corporation.

## Build & test

No build step: `app/` is served as-is (vanilla JS modules, HTML, CSS). The
dev tooling lives outside `app/` and needs Node.js.

```sh
npm install
npm run typecheck
npm run lint
npm run orphans   # every file in app/ must be used
npm run sw        # regenerate app/sw.js after any change in app/
npm test          # Playwright; drives an installed Chromium browser, see playwright.config.js
FUZZ=1 npx playwright test tests/fuzz.spec.js   # malformed files, ~25 s
node scripts/screenshots.mjs                    # the README screenshots
```

Documentation: [`docs/SPEC.md`](docs/SPEC.md) (product spec),
[`docs/decisions.md`](docs/decisions.md) (decision log),
[`docs/QA.md`](docs/QA.md) (manual test scenarios),
[`docs/RELEASE.md`](docs/RELEASE.md) (how a version is published),
[`docs/MEASURE.md`](docs/MEASURE.md) (measurements),
[`CHANGELOG.md`](CHANGELOG.md).
