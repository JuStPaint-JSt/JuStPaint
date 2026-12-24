<p align="center">
  <img src="app/images/icons/128x128.png" width="96" height="96" alt="JuStPaint icon">
</p>

<h1 align="center">JuStPaint</h1>

<p align="center">
  <b>Works like the Paint of Windows 11. On every system.</b><br>
  Under 2 MB, one click to install from your browser, works offline, updates itself.<br>
  No Copilot, no account, no telemetry.<br>
  <sub>JSt - JS Paint without the Pain</sub>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue"></a>
  <a href="#install"><img alt="Offline PWA" src="https://img.shields.io/badge/PWA-works_offline-5a2ca0"></a>
  <a href="#privacy"><img alt="Telemetry: none" src="https://img.shields.io/badge/telemetry-none-2ea44f"></a>
  <a href="#compared-with"><img alt="AI features: none" src="https://img.shields.io/badge/AI_features-none-2ea44f"></a>
</p>

<p align="center">
  <a href="https://justpaint-jst.github.io/JuStPaint/"><b>▶ Try JuStPaint</b></a>
  <br>
  <sub>Runs in your browser. Like it? Install it from there and keep it offline - no store, no account.</sub>
</p>

<p align="center">
  <a href="#why-justpaint">Why</a> ·
  <a href="#just-todays-paint">Just</a> ·
  <a href="#thanks-to-js-paint">JS Paint</a> ·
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
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/just-dark.webp">
    <img src="docs/images/just-light.webp" width="800" alt="JuStPaint with its default interface, Just: menus and a toolbar with tools, brushes, shapes and colors at the top, a size slider on the left and a picture of a house on the canvas">
  </picture>
</p>

## Why JuStPaint

**You already know it**

- The toolbar, menus, shortcuts and behavior of today's Windows 11 Paint,
  checked side by side with the original. Nothing to learn again.
- Microsoft makes Paint only for Windows. JuStPaint runs on Linux, Windows,
  macOS, ChromeOS and Android, in any modern Chromium browser.

**Nothing to set up**

- One click in the browser installs it: no store, no installer, no account.
- Under 2 MB. A photo from your phone is often bigger.
- 100 % offline after install. A new version downloads in the background and
  starts with the next launch, never in the middle of your work.
- It runs smoothly on a 14-year-old laptop, and every version is
  [measured](#performance), so it stays that way.

**You can check it, not just trust it**

- No telemetry, no accounts, no AI. The app talks to nothing but the site it
  was installed from: the browser itself blocks any other connection (a strict
  Content Security Policy).
- Open source (GPL-3.0-or-later): plain JavaScript, no framework, no build step.
- About 280 automated tests run in a real browser before every change goes in.
  They fail if a single request leaves the app's site.

## Just: today's Paint

**Just** is the interface JuStPaint opens in: the look and the workflow of
Windows 11 Paint, light or dark as your system. Some things it does better:

- **Custom colors stay** after you close the app.
- **The Magnifier gets there:** from 100 % to 200 % in 4 clicks, not 10.
- **The Size slider** also sets the thickness of lines and shapes, 1-248 px.

> [!NOTE]
> **Not there yet:** layers, opacity, some of the brushes and shapes. Their
> buttons are in place and say "Coming soon!" ([roadmap](#roadmap)). And Just
> needs a mouse and a wide window: a phone opens in the classic interface until
> there is a touch one (v2.5).

## Thanks to JS Paint

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/win98-dark.webp">
    <img src="docs/images/win98-classic.webp" width="620" alt="JuStPaint with the Windows 98 interface of JS Paint: the tool box on the left, the color box at the bottom">
  </picture>
</p>

There would be no JuStPaint without **[JS Paint](https://github.com/1j01/jspaint)**
by **Isaiah Odhner**: the Paint of Windows 98, in a browser. It is a great app. I
used it for years myself, and then thought that something like this could be
cool: the Paint of today, lighter, installed with one click. JuStPaint is built
on JS Paint 1.1.0.

**Its look stays for good,** Classic and Modern, light and dark: as a tribute to
its author, and for everyone who likes the old workflow better. You can change at
any time, also in the middle of a picture:

- to the classic look: **Settings** (the gear) **> Classic interface**;
- back to Just: **Extras > Themes > Just Light**.

**Coming from JS Paint?** This is what you get on top, also in the classic look:

- it starts in half the time and needs half the memory. JS Paint already runs
  well on old computers, so it is our [benchmark](#performance);
- an installed app that works offline and updates itself, in under 2 MB (JS
  Paint's desktop downloads: 84-117 MB);
- Undo that does not fill the memory, big pictures without freezes;
- zoom at the pointer with Ctrl+mouse wheel or a touchpad pinch.

New features go to Just. **Not here any more:** multi-user (Firebase), Imgur
upload, Load From URL, Render History As GIF, PDF import, Help Topics, speech
recognition, head tracker, dwell clicker, the Winter, Occult and Bubblegum
themes, the easter eggs, and 24 of the 26 languages. If you need one of these,
JS Paint is the better choice.

## Install

Open **<https://justpaint-jst.github.io/JuStPaint/>**, then:

| Where | How |
|---|---|
| Chrome, Edge, Brave on a computer | The install icon in the address bar, or the browser menu's install item |
| Android: Brave, Chrome | Menu > **Install app** (or **Add to Home screen**) |
| macOS: Safari 17 or newer [untested] | **File > Add to Dock** |
| iPhone, iPad: Safari [untested] | **Share > Add to Home Screen** |
| Firefox and others [untested] | Use it in a normal tab and bookmark it |

> [!IMPORTANT]
> This address (and a copy you host yourself) is the only official one.
> JuStPaint is free and needs no account. A copy on another site may be
> modified: its privacy promises are not ours.

Tested regularly in Brave on Linux and Android; other Chromium browsers
should work the same. On Linux the installed app is also in the file
manager's **Open With** menu for PNG, JPEG, GIF, BMP, WebP and TIFF files.

### Your own copy

Copy the `app/` folder to any static web server, over HTTPS or on
`localhost` - nothing to build. To try it on one computer, with Python:

```sh
python -m http.server 8642 --bind 127.0.0.1 --directory app
```

then open `http://127.0.0.1:8642/`, install it and stop the server: the
installed app does not need it any more. Pick a port you use for nothing
else: whatever runs there later shares the app's storage. (Opening `index.html`
from disk does not work: a Service Worker needs `https://` or `localhost`.)
Keep the same address later: the installed app and your autosaves belong to
it. Serve `sw.js` with `Cache-Control: no-cache`, so browsers see new
versions quickly.

## Features

- **Paint's tools:** free-form and rectangle select, eraser, fill, pick
  color, magnifier, pencil, brush, airbrush, text, line, curve, rectangle,
  polygon, ellipse, rounded rectangle.
- **Image:** crop, flip and rotate (any angle), resize and skew, invert
  colors, a new size.
- **Files:** opens PNG, JPEG, GIF, BMP, WebP and TIFF; saves PNG, JPEG,
  BMP (monochrome to 24-bit), WebP and TIFF. Paste a screenshot with
  Ctrl+V, or drag and drop a file.
- **Text** (Just): fonts, sizes, colors and styles mixed in one text box.
- **Colors:** Edit colors with a spectrum, hex, RGB and HSV (Just); Get
  Colors and Save Colors for palette files (Windows 98).
- **Rulers and gridlines** (Just) that adapt to the zoom.
- **Undo without limit** and without filling the memory, plus **Edit >
  History**, which goes back to any earlier state, even one Undo cannot reach.
- **Autosave:** every picture you open, paste or draw is kept on your
  device. **File > Manage Storage** shows and deletes these copies.
- **Zoom** at the pointer with Ctrl+mouse wheel or a touchpad pinch.
- **Print** prints only the picture.
- **Keyboard:** the installed app uses the real Windows 98 shortcuts
  (Ctrl+N, Ctrl+W, Ctrl+PgUp...); in a browser tab, which keeps those keys
  for itself, the menus show the alternatives.
- **Languages:** English and Polish.

### Two settings for Brave

**Fingerprinting protection** changes a few pixels each time a page reads a
picture back from a canvas. In a paint app that adds faint noise on every
autosave and save, and makes big images slower. JuStPaint checks for it at
every start (on your device: a small gray square, drawn in memory and read
back) and shows a message with the way to allow the app's site in Brave
Shields. A PNG you only open and look at stays exact.

**Saving over the original file:** **File > Save** downloads a file, like
any website. Turn on Brave settings > Downloads > **Ask where to save each
file before downloading** to pick the folder and name each time, and to
overwrite the original. (Chrome and Edge have the same setting.)

## What JuStPaint does not do

Better to know before you start:

- **No layers yet** (planned for v3) and **no phone interface yet** (planned
  for v2.5): a phone gets the classic interface, with touch.
- **No sync, no cloud.** Your pictures and autosaves stay in one browser on
  one device. Moving them means saving files.
- **Tested only in Chromium browsers.** Firefox cannot install it as an app.
- **File > Save does not overwrite the original** unless you change a
  browser setting ([how](#two-settings-for-brave)).
- **Some features of JS Paint are gone** ([the list](#thanks-to-js-paint)).

## Privacy

JuStPaint never sends your pictures, or anything else, anywhere. The full
policy: [`app/PRIVACY.txt`](app/PRIVACY.txt) (in the app: Help > About
Paint > Privacy Policy).

- **On your device:** autosaves, settings and the app's own files, in the
  browser's storage for the app's address. **File > Manage Storage** deletes
  autosaves; clearing the browser's site data for that address deletes
  everything.
- **GitHub Pages:** the public copy is served by GitHub (Microsoft). Like any
  web server, GitHub receives your IP address, your browser's user agent
  and the usual request headers: at the first start, when a new version is
  out, and with the update check each time you start the app while online.
  GitHub says it logs and stores the IP address of GitHub Pages visitors for
  security purposes
  ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)).
  The app says so once, on the first launch. To avoid it, host
  [your own copy](#your-own-copy).
- **Enforced, not promised:** the Content Security Policy in `index.html`
  allows scripts, styles, fonts, images and connections only from the app's
  own origin (plus `data:` and `blob:` for your images), no inline scripts,
  no forms, no frames. The tests check it, and fail if any request leaves
  the origin.
- **No remote code:** no CDNs, analytics, error reporting or remote fonts.
  The libraries in `app/lib/` are local copies, checked against the OSV
  vulnerability database at each audit (none known in 2.0.0).
- **External links** open only on a click, in a new tab, without a referrer.
- **Malformed files:** a fuzz test feeds truncated and corrupted pictures and
  palettes to the decoders; none may hang the tab or throw an uncaught error.

Found a security problem? Please report it privately through the
repository's **Security** tab (Report a vulnerability), not in a public
issue. Anything else: [issues](https://github.com/JuStPaint-JSt/JuStPaint/issues).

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

Measured, never estimated; the method, the machine and the ranges are in
[`docs/MEASURE.md`](docs/MEASURE.md). JuStPaint takes **under 2 MB** on your
device, both interfaces included (JS Paint's desktop downloads:
[84-117 MB](https://github.com/1j01/jspaint/releases/tag/v1.1.0)). Next to JS
Paint 1.1.0, the version it is based on (2026-12-24, Intel i5-8250U, Linux,
Brave; JuStPaint 2.0.0):

|  | JS Paint 1.1.0 | JuStPaint, Just | JuStPaint, classic interface |
|---|---|---|---|
| Start, nothing cached | 543 ms | 304 ms | 265 ms |
| Start, installed app | - (no Service Worker) | 148 ms | 139 ms |
| Memory of the page (PSS) | 183 MiB | 121 MiB | 112 MiB |
| Memory after 50 strokes on a 3072x2048 picture, graphics memory included | 2.4 GB | 0.7 GB | 0.5 GB |
| Received at start (no compression) | 4.1 MB in 113 requests, plus 23 to other sites (blocked) | 1.0 MB in 63 requests | 0.8 MB in 57 requests |

The same next to Windows 11 Paint follows after measurements in a virtual
machine.

## FAQ

**Where are my pictures?** In your browser's storage for the app's
address, on this device only. **File > Manage Storage** lists every
autosave, newest first.

**How do I back up a picture, or move it to another device?** Save it as a
file: **File > Save**. For an older autosave: **File > Manage Storage**,
**Open** it, then save.

**What deletes my autosaves?** **Remove** in Manage Storage, or clearing
the browser's site data for the app's address. Uninstalling may delete
them too, if the browser offers to clear the app's data and you accept.
Save anything you want to keep as a file first.

**How do I uninstall it?** Like the browser's other installed apps: on a
computer, in the app window's menu (or the browser's apps page); on
Android, long-press the icon.

**Does it work on an iPhone or iPad?** Untested. Add it to the Home Screen
and use it from there: Safari may clear the storage of websites you have not
opened for a while.

## Roadmap

In this order, no dates: each version comes when it is done and tested
([`docs/SPEC.md`](docs/SPEC.md)).

- **v2.1 - Windows 11 Paint drawing features:** new brush types, more
  shapes, outline and fill styles, opacity, smooth edges.
- **v2.5 - mobile:** a touch interface for phones.
- **v3 - layers.**

Every version so far: [`CHANGELOG.md`](CHANGELOG.md).

## Why I made this

[TODO]

## Built with

- [JS Paint](https://github.com/1j01/jspaint) 1.1.0 by Isaiah Odhner (MIT,
  [`app/LICENSE.txt`](app/LICENSE.txt)), the base of JuStPaint. Thank you,
  Isaiah, and all JS Paint contributors.
- Claude Code with Anthropic's Claude Opus models wrote the code; WiN
  decided what the app should be, reviewed the work and tested every
  version by hand.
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
npm run libs      # app/lib/ from its readable sources in vendor/
npm run sw        # regenerate app/sw.js after any change in app/
npm test          # Playwright; drives an installed Chromium browser, see playwright.config.js
FUZZ=1 npx playwright test tests/fuzz.spec.js   # malformed files, ~25 s
node scripts/screenshots.mjs                    # the README screenshots
```

In [`docs/`](docs): the product spec, the decision log, the manual tests,
how a version is released and how it is measured.
