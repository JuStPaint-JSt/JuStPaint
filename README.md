<p align="center">
  <img src="app/images/icons/128x128.png" width="96" height="96" alt="JuStPaint icon">
</p>

<h1 align="center">JuStPaint (JSt)</h1>

<p align="center">
  JS Paint without the Pain. With Fluent UI, ~2-3x performance improvements and lots of extras! <br>
  Supports every OS - including Linux and Android/iOS! Light, offline, no useless features. And no Copilot.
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
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="#two-interfaces">Interfaces</a> ·
  <a href="#what-justpaint-will-never-do">Never</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#performance">Performance</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#build--test">Build</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/just-dark.webp">
    <img src="docs/images/just-light.webp" width="800" alt="JuStPaint with its default interface, Just: menus and a toolbar with tools, brushes, shapes and colors at the top, a size slider on the left and a picture of a house on the canvas">
  </picture>
  <br><sub>Just, the Windows 11 style interface it opens in: light or dark, as your system.</sub>
</p>

> [!NOTE]
> The complete Windows 98 style interface of JS Paint is still there, one
> click away - see [Two interfaces](#two-interfaces).

> [!IMPORTANT]
> The only official copy is **<https://justpaint-jst.github.io/JuStPaint/>**
> (and copies you host yourself). JuStPaint is free and needs no account. A
> copy on another site may be modified: its privacy promises are not ours.

## Why JuStPaint

- **One Paint everywhere:** Linux, Windows, macOS, ChromeOS and Android, in
  any modern Chromium browser, and iPhone in its own.
- **Installs from a link.** No store, no installer, no account. About
  2 MB in total.
- **100 % offline after install.** Starting, drawing and saving need no
  network.
- **Updates itself, quietly:** a new version downloads in the background and
  starts with the next launch, never in the middle of your work.
- **No telemetry, no accounts, no AI.** The app talks to nothing but the
  site it was installed from. Not "we promise": the browser itself blocks
  any other connection (a strict Content Security Policy), and every test
  fails if a request leaves the app's site.
- **No bloat.** Paint's tools, menus and dialogs, and nothing that is not
  Paint.
- **Open source** under GPL-3.0-or-later.

## Install

Open **<https://justpaint-jst.github.io/JuStPaint/>**, then:

| Where | How |
|---|---|
| Chrome, Edge, Brave on a computer | The install icon in the address bar, or the browser menu's install item |
| Android: Brave, Chrome | Menu > **Install app** (or **Add to Home screen**) |
| macOS: Safari 17 or newer [untested] | **File > Add to Dock** |
| iPhone, iPad: Safari | **Share > Add to Home Screen** |
| Firefox and others [untested] | Use it in a normal tab and bookmark it |

Tested regularly in Brave on Linux and Android, and tried on an iPhone; other Chromium browsers
should work the same. On Linux the installed app is also in the file
manager's **Open With** menu for PNG, JPEG, GIF, BMP, WebP, TIFF and `.paint`
files.

### Host your own JuStPaint, fully local

One command, and JuStPaint runs from your own computer, with no website in between
(it needs Git and Python; on some systems Python is called `python3`):

```sh
git clone https://github.com/JuStPaint-JSt/JuStPaint && python -m http.server 8642 --bind 127.0.0.1 --directory JuStPaint/app
```

Open `http://127.0.0.1:8642/`, install it and stop the server: the installed app
does not need it any more.

- **Pick a port you use for nothing else, and keep it.** The installed app and your
  autosaves belong to that address, and whatever runs there later shares its storage.
- **On a server of your own:** copy the `app/` folder to any static web server with
  HTTPS. There is nothing to build. Serve `sw.js` with `Cache-Control: no-cache`, so
  browsers see new versions quickly.
- **Opening `index.html` from disk does not work:** a Service Worker needs `https://` or
  `localhost`.

## Features

- ✏️ **Paint's tools:** free-form and rectangle select, eraser, fill, pick
  color, magnifier, pencil, brush, airbrush, text, line, curve, rectangle,
  polygon, ellipse, rounded rectangle.
- 🗂️ **Layers** (Just): add, hide, copy, merge and move them, over a background in
  any color or none.
- ✂️ **Remove background** (Just): one click, on your device, without AI. Best on
  drawings, logos and photos with a plain background.
- 🖌️ **Brushes and shapes of Windows 11 Paint** (Just): soft edges, crayon, oil,
  watercolor and more, with opacity. A new shape stays open to changes until you
  click elsewhere; shapes, selections and text can be turned.
- 🔄 **Image menu:** flip and rotate (any angle), stretch and skew, invert
  colors, attributes, clear image.
- 💾 **Files:** opens PNG, JPEG, GIF, BMP, WebP and TIFF; saves PNG, JPEG,
  BMP (monochrome to 24-bit), WebP and TIFF. Paste a screenshot with
  Ctrl+V, or drag and drop a file. **Ctrl+S** writes into the file you opened,
  where the browser allows it ([where](#saving-over-the-original-file)).
- 📁 **Paint projects** (Just): opens and saves `.paint` files with all layers, also
  those of Windows 11 Paint.
- 🔤 **Text** (Just): fonts, sizes, colors and styles mixed in one text box.
- 🎨 **Colors:** Edit Colors, and Get Colors / Save Colors for palette files. In
  Just: a spectrum, hex, RGB and HSV.
- 📐 **Rulers and gridlines** (Just) that adapt to the zoom.
- ↩️ **Undo without limit** and without filling the memory, plus **Edit >
  History**, which goes back to any earlier state, even one Undo cannot reach.
- 🛟 **Autosave:** every picture you open, paste or draw is kept on your
  device. **File > Manage Storage** shows and deletes these copies.
- 🌗 **Themes:** Just, Classic and Modern, each light and dark, or as your
  system's setting.
- 🔍 **Zoom** at the pointer with Ctrl+mouse wheel or a touchpad pinch, on a touch
  screen with two fingers.
- 🖨️ **Print** prints only the picture.
- ⌨️ **Keyboard:** the installed app uses the real Windows 98 shortcuts
  (Ctrl+N, Ctrl+W, Ctrl+PgUp...); in a browser tab, which keeps those keys
  for itself, the menus show the alternatives. Just has the shortcuts of Windows 11
  Paint.
- 🌍 **Languages:** English and Polish.

What came with each version: [`CHANGELOG.md`](CHANGELOG.md).

### Saving over the original file

**File > Save** (Ctrl+S) writes into the file you opened. The browser asks once
whether the app may change it.

| Where | Files that Save writes into |
|---|---|
| Chrome, Edge | Every file you opened or saved with **Save as** in Just, dropped on the window, or opened with "Open with" |
| Brave | Files opened with "Open with" in the installed app |
| Phones, Firefox, Safari | None: Save downloads a new copy, like any website |

A file with more in it than one picture (a TIFF with pages, an animation, a
camera's raw file) is never written over: Save makes a new one.

Where Save downloads a copy, turn on the browser's **Ask where to save each file
before downloading** (Settings > Downloads) to pick the folder and name each time,
and to overwrite the original.

### A setting for Brave

**Fingerprinting protection** changes a few pixels each time a page reads a
picture back from a canvas. In a paint app that adds faint noise on every
autosave and save, and makes big images slower. JuStPaint checks for it at
every start (on your device: a small gray square, drawn in memory and read
back) and shows a message with the way to allow the app's site in Brave
Shields. A PNG you only open and look at stays exact.

## Two interfaces

**Just** is the interface JuStPaint opens in, made after today's Windows 11
Paint.

**7 things JuStPaint does and Windows 11 Paint does not:**

- 🕘 **A history of every step:** see all you did, one by one, and go back to any of it,
  even to what Undo cannot reach.
- ✂️ **Remove background without AI:** about 2 seconds for a 12.5-megapixel photo on a
  15-year-old laptop.
- 🖼️ **Recent drawings as you left them:** the last ten, with small previews. They open
  even if the file is gone.
- 🎨 **Custom colors that stay** after you close the app.
- 👁️ **Projects that remember** which layers were hidden and which one you were
  drawing on.
- 📏 **One Size slider for everything:** it also sets the thickness of lines and shapes,
  1-248 px.
- 🔍 **A faster Magnifier:** from 100 % to 200 % in 4 clicks instead of 10.

**On a phone** the same tools are in other places: the toolbar at the bottom, for
the thumb, with a row of options over it, and lists that open over both. One finger
draws, two move and zoom the picture.

**The Windows 98 style interface** of JS Paint has its complete menus, Tool Box and
Color Box.

- To the Windows 98 style: **Settings** (the gear) **> Classic interface**.
- Back to Just: **Extras > Themes > Just Light** (or Just Dark).

You can change it at any time, also in the middle of a picture.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/win98-dark.webp">
    <img src="docs/images/win98-classic.webp" width="620" alt="JuStPaint with the Windows 98 style interface: the tool box on the left, the color box at the bottom and a picture of a house on the canvas">
  </picture>
  <br><sub>The Windows 98 style interface, Classic Light (Classic Dark if GitHub is dark).</sub>
</p>

## What JuStPaint will never do

- **Track you.** No telemetry, no analytics, no ads.
- **Ask for an account.** There is nothing to sign in to.
- **Sell you AI credits.** No Copilot, no generative AI, no subscription.

## Good to know

Better to know before you start:

- **Layers only in Just.** The Windows 98 style interface opens a project as one
  picture.
- **No sync, no cloud.** Your pictures and autosaves stay in one browser on
  one device. Moving them means saving files.
- **Tested mostly in Chromium browsers,** and on an iPhone. Firefox cannot install it as
  an app.
- **File > Save cannot overwrite every file in every browser**
  ([where it can](#saving-over-the-original-file)).
- **Removed from JS Paint 1.1.0:** multi-user (Firebase), Imgur upload, Load
  From URL, Render History As GIF, PDF import, Help Topics, speech
  recognition, head tracker, dwell clicker, the Winter, Occult and
  Bubblegum themes, the easter eggs, and 24 of the 26 languages.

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
  The browser makes that check by itself; no web app can turn it off.
  GitHub says it logs and stores the IP address of GitHub Pages visitors for
  security purposes
  ([GitHub Docs](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)).
  The app says so once, on the first launch. To avoid it, host
  [your own copy](#host-your-own-justpaint-fully-local); `PRIVACY.txt` has another way, too.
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
| Runs on | Linux, Windows, macOS, ChromeOS, Android, iOS | Any system with a browser | Windows |
| Telemetry and network | None: only the site it was installed from (app files, update check) | "Doesn't track you"; Imgur upload, multi-user (Firebase), image search and image fetching go through third-party services [^jsp] | Its AI features use Microsoft cloud services for safety checks [^ms-ai] |
| Account needed | No | No | Not for drawing. For the Copilot+ PC features [^ms-ai] and Image Creator yes, and Image Creator also asks for a subscription [^wl] |
| Generative AI | None | None | On Copilot+ PCs: Cocreator, Sticker generator, Object Select; on Snapdragon Copilot+ PCs also Generative fill [^ms-ai] |
| Layers | Yes | No | Yes [^ms-layers] |
| Remove background | Yes, without AI | No | Yes, free as well [^wl] |
| Paint projects with layers (`.paint`) | Opens and saves | No | Opens and saves |
| History | A list of every step: go back to any of them, even one Undo cannot reach | The same | Undo and Redo |
| File > Recent | Your last ten drawings as you left them, even if the file is gone | No list; autosaves are in Manage Storage | Files you opened |
| License | GPL-3.0-or-later, open source | MIT, open source | Proprietary, from the [Microsoft Store](https://apps.microsoft.com/detail/9pcfs5b6t72h) |

[^jsp]: JS Paint [privacy policy](https://jspaint.app/privacy.html).
[^ms-ai]: Microsoft Support, [Use Copilot+ PC features in Paint](https://support.microsoft.com/en-us/windows/ai/ai-apps/use-copilot-pc-features-in-paint).
[^wl]: Windows Latest, [Windows 11 now wants a Microsoft account before you can use the AI tools of Paint and Notepad](https://www.windowslatest.com/2026/12/22/paint-and-notepad-have-been-account-free-since-windows-1-0-but-windows-11-now-wants-a-microsoft-account-before-you-can-use-their-ai-tools/) (2026-12-22).
[^ms-layers]: Windows Insider Blog, [Paint app update adding support for layers and transparency](https://blogs.windows.com/windows-insider/2023/09/18/paint-app-update-adding-support-for-layers-and-transparency-begins-rolling-out-to-windows-insiders/) (2023-09-18).

## Performance

The method, the machine and the ranges are in
[`docs/MEASURE.md`](docs/MEASURE.md). JuStPaint takes **about 2 MB** on your
device, both interfaces included (JS Paint's desktop downloads:
[84-117 MB](https://github.com/1j01/jspaint/releases/tag/v1.1.0)). Next to JS
Paint 1.1.0, the version it is based on (Intel i5-8250U, Linux, Brave; the start:
2026-12-28, JuStPaint 3.2.0, both apps opened before; the rest: 2026-12-24,
JuStPaint 2.0.0):

|  | JS Paint 1.1.0 | JuStPaint, Just | JuStPaint, classic interface |
|---|---|---|---|
| Start, the browser already running | 308 ms | 92 ms | not measured |
| Start, no browser running | 898 ms | 487 ms | not measured |
| Memory of the page (PSS) | 183 MiB | 121 MiB | 112 MiB |
| Memory after 50 strokes on a 3072x2048 picture, graphics memory included | 2.4 GB | 0.7 GB | 0.5 GB |
| Received at start (no compression) | 4.1 MB in 113 requests, plus 23 to other sites (blocked) | 1.0 MB in 63 requests | 0.8 MB in 57 requests |

Next to Windows 11 Paint, in a virtual machine (2026-12-28, JuStPaint installed in
Edge): Paint's package takes 436 MB, JuStPaint about 2 MB. But Paint starts sooner
(1.4 s against 1.8 s with an Edge window open, 3.0 s when Edge has to start too) and
needs less memory: JuStPaint brings no engine of its own, it uses the browser's.

## FAQ

**Where are my pictures?** In your browser's storage for the app's
address, on this device only. **File > Manage Storage** lists every
autosave, newest first.

**How do I back up a picture, or move it to another device?** Save it as a
file: **File > Save as**, or **Save as project** to keep the layers. For an older
autosave: **File > Manage Storage**, **Open** it, then save.

**What is in File > Recent?** The last ten drawings that were open here, as
you left them: the app's own copies, so they open even if the file is gone.
**Settings > Remember recent drawings** turns the list off and empties it.

**What deletes my autosaves?** **Remove** in Manage Storage, or clearing
the browser's site data for the app's address. Uninstalling may delete
them too, if the browser offers to clear the app's data and you accept.
Save anything you want to keep as a file first.

**How do I uninstall it?** Like the browser's other installed apps: on a
computer, in the app window's menu (or the browser's apps page); on
Android, long-press the icon.

**Does it work on an iPhone or iPad?** Yes, tried on an iPhone. Add it to the Home Screen
and use it from there: Safari may clear the storage of websites you have not
opened for a while.

## Why I made this

I have used Linux for 7 years, and all that time I had no Paint. The alternatives worked differently, were heavy, or had not been updated for years. The one I found and kept was JS Paint: open source, tiny, the Paint of Windows 98 with improvements. A year ago I made a lite version of it by deleting files until something broke. JuStPaint is the proper one.

Everybody knows Paint. It should be there for everybody, on every system: free, light, open, with no store, no AI and no sign-in button.

## About me

Hi, I'm WiN. I have been poking around in phones and computers pretty much since I was born, opening every menu and trying every option.

I never had good hardware. My first laptop came with a Core i3-2310M and a hard drive, and it taught me everything: how to take a laptop apart, swap the parts, and get all there is out of it. Today it is about 15 years old, and I still use it. By now it has another processor (an i7-2670QM), new RAM, a new network card, new thermal paste and an SSD. I call it *HYPER Złomek*, Polish for something like "hyper junk heap", with love. It fits into my workflow so well that I never feel it is a slow one. What counts is not how old your hardware is or which processor it has, but how you set it up, how you use it and how you take care of it.

It is also my benchmark. What I use has to run on everything I have, from that laptop to the PC with an RTX card that I have today. If it can open a browser and play YouTube, a Paint has no excuse to be slow on it. Windows 11 does not officially support its processor, so today's Paint is not an option there. JuStPaint is.

I have been on Linux since 2019, first Mint, now CachyOS. I set up my first Raspberry Pi about 8 years ago, and today I host my own cloud and DNS at home. My first public project was [OptiGreat](https://github.com/WszystkoiNic/OptiGreat) (2021), a Windows optimizer that I wrote by hand in Batch. If I use something, I have to know how it works.

**Why free and open source?** Because Paint is for everybody, and I would feel bad charging for it. And because open source does not disappear: if I ever stop working on JuStPaint, somebody else can take the code and make it better than I did. This one started like that, too: Isaiah shared JS Paint, and I could build on it.

**How it is made:** Claude Code writes the code. The ideas, the design, the decisions and the testing are mine. The app itself has no AI in it.

## Support

Found a bug or have an idea? [Open an issue](https://github.com/JuStPaint-JSt/JuStPaint/issues). JuStPaint is free; if you want to chip in anyway, there is [GitHub Sponsors](https://github.com/sponsors/WszystkoiNic).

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
