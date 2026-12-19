# JuStPaint (JSt)

**JS Paint without the Pain - JSt. Just paint.**

A lightweight, offline MS Paint remake: a stripped-down fork of
[JS Paint](https://github.com/1j01/jspaint) 1.1.0 by Isaiah Odhner, made to
paste a screenshot, crop, rotate, scribble and save - fast, and without the
network.

- **Classic Paint.** Every MS Paint tool, menu and dialog, as in JS Paint.
  History, Manage Storage and four themes (Classic and Modern, light and
  dark) stay, plus "System", which follows the system light/dark setting.
  English and Polish.
- **Offline.** An installable web app (PWA). After the first start it runs
  with no network.
- **Private.** It talks only to the server it was installed from: no
  analytics, no Firebase, no CDNs, no remote fonts. A strict Content
  Security Policy and the tests enforce it.
- **Light.** Everything that is not Paint is gone: multi-user, Imgur upload,
  speech recognition, head tracking, Help Topics, PDF import, extra themes
  and languages, the desktop (Electron) build. About 2.4 MB in total.

Targets: Brave on Linux and Android. Other Chromium browsers should work but
are not tested. Firefox cannot install web apps on desktop.

## Install

A Service Worker needs `https://` or `localhost`; opening `index.html` from
disk (`file://`) does not work.

1. Open the app in Brave: the public copy at
   <https://wszystkoinic.github.io/JuStPaint/>, or your own copy (below).
2. Brave menu > **Install app** (on Android: **Install app** or **Add to
   Home screen**).
3. Start it from your app menu. From now on it starts offline too.

On Linux the installed app also shows up in the file manager's
**Open With** menu for PNG, JPEG, GIF, BMP, WebP and TIFF files.

### Your own copy

Copy the `app/` folder to any static web server. To try it on one computer,
with Python:

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory app
```

then open `http://127.0.0.1:8000/` and install it. Keep the same address
(host and port) later: browser storage, the installed app and your
autosaves belong to that address.

Serve `sw.js` with `Cache-Control: no-cache`, so browsers see new versions
quickly.

### GitHub Pages

On a `*.github.io` copy, every online launch asks GitHub for `sw.js` to check
for updates, so GitHub (Microsoft) sees your IP address. The app says so once,
on the first launch. Your own copy avoids it.

## Updates

A new version downloads in the background and is used from the **next
launch**: an open window is never changed under you. **Extras > Project
News** tells you what changed.

## Autosave

Like JS Paint, the app keeps a copy of every image you open, paste or draw in
the browser's storage on your device, pasted screenshots included. Nothing
leaves the device. To see and delete these copies: **Extras > Manage
Storage**. Clearing the browser's site data for the app's address deletes
them too.

## Saving in Brave

Brave ships without the File System Access API, so **File > Save**
downloads a new file instead of overwriting the one you opened. Two options:

- Brave settings > Downloads > **Ask where to save each file before
  downloading**: you pick the folder and name, and can overwrite the
  original. No flags needed.
- Optional: enable `brave://flags/#file-system-access-api`. Save then
  overwrites the opened file directly, like a desktop app.

The app works fully without the flag.

## Development

No build step: `app/` is served as-is (vanilla JS modules, HTML, CSS). Dev
tooling lives outside `app/` and needs Node.js.

```sh
npm install
npm run typecheck
npm run lint
npm run sw     # regenerate app/sw.js after any change in app/
npm test       # Playwright, drives an installed Brave (playwright.config.js)
```

Documentation: [`docs/SPEC.md`](docs/SPEC.md) (product spec),
[`docs/decisions.md`](docs/decisions.md) (decision log),
[`docs/QA.md`](docs/QA.md) (manual test scenarios),
[`docs/RELEASE.md`](docs/RELEASE.md) (how a version is published),
[`CHANGELOG.md`](CHANGELOG.md).

JuStPaint was made with Claude Code, an AI coding assistant: it wrote the
code; WiN decided what the app should be, reviewed the work and tested
every version by hand.

## Security and privacy

What the app does with your data: [`app/PRIVACY.txt`](app/PRIVACY.txt)
(also in the app: Help > About Paint > Privacy Policy). In short, nothing
leaves your device.

How that is enforced and checked:

- **Content Security Policy** in `index.html`: scripts, styles, fonts,
  images and connections only from the app's own origin (plus `data:` and
  `blob:` for your images); no inline scripts, no forms, no frames.
- **Tests:** every Playwright test fails on any request that leaves the
  origin, and a test checks the CSP itself.
- **No remote code:** no CDNs, analytics, error reporting or remote fonts.
  The libraries in `app/lib/` are local copies, checked against the OSV
  vulnerability database at each audit (none known in 1.7.0).
- **External links** (About, Send feedback) open only on a click, in a new
  tab, without a referrer.
- **Malformed files:** a fuzz test feeds truncated and corrupted PNG, BMP,
  JPEG, WebP, TIFF and palette files to the decoders; none may hang the tab or
  throw an uncaught error (`FUZZ=1 npx playwright test tests/fuzz.spec.js`).
- **Service Worker:** handles only same-origin GET requests and serves the
  app from one versioned cache; a new version waits for the next launch.
- **Audits:** a privacy and security review of `app/` before 1.0.0 and
  again before publishing (1.7.0); the findings and fixes are in
  [`docs/decisions.md`](docs/decisions.md) (D-030).

Found a security problem? Please report it privately through the
repository's **Security** tab (Report a vulnerability), not in a public
issue. Anything else: [issues](https://github.com/WszystkoiNic/JuStPaint/issues).

## License and credits

- Our changes: GPL-3.0-or-later ([`LICENSE`](LICENSE)).
- JS Paint by Isaiah Odhner: MIT ([`app/LICENSE.txt`](app/LICENSE.txt)).
  Thank you, Isaiah, and all JS Paint contributors.
- Third-party libraries in `app/lib/` keep their own licenses
  ([`app/THIRD-PARTY-NOTICES.txt`](app/THIRD-PARTY-NOTICES.txt)).
- Details: [`NOTICE`](NOTICE).
