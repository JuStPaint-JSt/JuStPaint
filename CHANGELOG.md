# Changelog

JuStPaint versions (D-016). Each release also gets a Project News entry in
`app/index.html` - that is what users see in the app (D-007). The upstream
JS Paint changelog stays in `app/CHANGELOG.md`.

## 1.5.0 - 2026-12-11

Small improvements. The Classic and Modern themes keep Windows 98 Paint
behavior (D-031).

### Added
- Theme "System": follows the system light/dark setting with Modern Light
  or Modern Dark, and switches at once when the system does. The default
  for anyone who never chose a theme.
- Ctrl+mouse wheel and touchpad pinch zoom at the cursor, like Alt+wheel;
  the browser no longer zooms the whole window.
- In the installed app the menus show the real Windows 98 shortcuts
  (Ctrl+N, Ctrl+T, Ctrl+R, Ctrl+W, Ctrl+PgUp, Ctrl+PgDn, Ctrl+Shift+N,
  Alt+F4) instead of the browser tab fallbacks.

### Fixed
- View > View Bitmap chosen with the keyboard (Alt+V, V) closed at once
  with an error.
- Image > Attributes accepted 0 or an empty size and quietly made the
  picture 1 pixel; it now asks for a positive integer.

## 1.0.0 - 2026-12-11

First version: JS Paint 1.1.0, stripped down and made offline.

### Added
- Offline installable app: Service Worker precache of the whole app; a new
  version is used from the next launch, never mid-session.
- "Open with" from the file manager for PNG, JPEG, GIF, BMP, WebP and TIFF.
- Strict Content Security Policy: nothing outside the app's own origin.
- One-time privacy notice on GitHub Pages copies.
- JuStPaint name, icon and About.
- Polish translations for the strings JS Paint added; menu access keys
  (Alt+letter) work in Polish.
- License notices of the bundled libraries, linked from About.

### Fixed
- A broken or truncated PNG no longer freezes the tab for good.
- A broken BMP, PNG or TIFF shows "Paint cannot open this file" instead of
  "Internal application error".
- Small interlaced PNGs open correctly.

### Removed
- Multi-user (Firebase), Imgur upload, Load From URL, update checks to
  jspaint.app.
- Speech recognition, head tracker, dwell clicker, Enlarge UI, Quick Undo,
  Vertical Color Box.
- Help Topics, PDF import, Draw Randomly, Render History As GIF.
- Themes other than Classic and Modern (light and dark); languages other
  than English and Polish; seasonal themes and easter eggs.
- Desktop (Electron) build, website pages, external links and donation
  links of JS Paint.
