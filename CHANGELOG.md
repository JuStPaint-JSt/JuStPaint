# Changelog

JuStPaint versions (D-016). Each release also gets a Project News entry in
`app/index.html` - that is what users see in the app (D-007). The upstream
JS Paint changelog stays in `app/CHANGELOG.md`.

## Unreleased

Planned as **2.0.0 - Paint++** (D-062).

### Highlights
What Windows 11 Paint cannot do (in Just, the Windows 11 style interface):
- **Custom colors stay.** The colors you make in Edit colors are still there after
  you close the app; Windows 11 Paint forgets them.
- **A Magnifier that gets there.** By 25 points per click (by 10 under 50 %, by 50 from
  600 %): from 100 % to 200 % in 4 clicks instead of 10.

### Changed
- The links in About and the Privacy Policy lead to the project's new home on
  GitHub, `JuStPaint-JSt/JuStPaint`.

- Faster on big pictures: Invert color up to 6 times, Fill of a small area 4 to 5
  times, of a big one 1.6 times (6000x4000). Undo keeps only the part that Fill
  changed.

### Fixed
- Fill, and a new size in Image > Attributes, no longer change other pixels by a step when
  the browser adds noise to what a page reads (Brave's fingerprinting protection).
- Classic Dark: links (About, Project News, the news indicator) can be read;
  they were dark blue on black.

### In progress
"Just", the Windows 11 style interface, still behind its developer flag:
- Message boxes, Save As, Custom rotation, History, Manage Storage, Project
  News and Thumbnail look like Windows 11 windows, light and dark. "Do you
  want to save your work?" asks in the words of Windows 11 Paint.
- The canvas menu opens exactly at the pointer; the status bar's numbers
  stand on one line.
- Just Dark: black instead of dark green around the picture in full screen.
- Zoom animation: about half the work per frame, much smoother on slow or
  power-saving computers; the same look.
- Animations as in Windows 11: menus and lists slide out from under their
  button and fade away, windows settle in and leave, Settings, the text bar,
  the sliders and the hidden toolbar move, hover fades. In a narrower window
  the toolbar's groups glide and melt into their buttons (Windows 11 jumps).
  Settings > "Animations" turns them off. They cost little: the page sleeps
  while the graphics card moves things.
- The toolbar folds only when there is no room, the shapes column by column.
- The Magnifier zooms out with the right button, smoothly, around the pointer.
- Image Properties and Resize and Skew check what is typed at once, as Windows 11:
  a red frame around a wrong value, a gray OK. A size no picture can have (over
  65535 px on a side) no longer empties it. A button empties the field.
- The selected color, Color 1 or Color 2, is the main one, as in Windows 11 Paint: the
  left button draws with it, the right button with the other, with every tool; a right
  click on a color of the palette sets the other one. It stays selected after File > New.
- The eraser leaves white whichever color is selected, as in Windows 11 Paint, and so do a
  moved selection, a bigger canvas and Skew (it was Color 2). Its right button turns the
  selected color into the other one, also on a transparent picture.
- Icons as in Windows 11 Paint: colored tools, icons in File, Edit and View, as
  big as there.
- Tools in the order of Windows 11 Paint; the tool, shape and list item in use
  are marked in the accent color; Outline and Fill show what they do.
- Shapes start with 5 px; "No outline" and "No fill" work together. The Color
  picker sets the color that is selected, 1 or 2.
- Text: font, size, color, bold, italic, underline and strikethrough belong to
  the selected letters, or to what is typed next, and can be mixed in one text
  box. Ctrl+Z takes back letter by letter. Pasted text keeps its formatting;
  nothing else of the copied page gets in. The caret has the text's color.
- Text has the color that is selected, Color 1 or Color 2 (it was always Color 1),
  also when the other one is selected while typing; Background fill has the other.
- Message boxes have sounds of KDE's Ocean theme instead of the Windows 98 one.
- Big pictures (over about 10 million pixels, 3600x3100) zoom below 100 % as
  smoothly as small ones; strokes there are smoother too.
- With a text box open, a zoom keeps the point under the cursor instead of
  jumping back to the text; without animations also at the picture's corner.

## 1.8.0 - 2026-12-22

Optimization and a security audit (D-047 - D-050): less memory, a faster
start, a smaller app, the same behavior.

### Changed
- Undo takes far less memory: only what each step changed is kept, not the
  whole picture. 50 strokes on a 3072x2048 picture: 0.26 GB instead of
  1.6 GB (D-047). Moving a big selection no longer stutters.
- Faster start (about a third; about a quarter in Just) and about 30 MB
  less memory: the sound, the polygon engine and the PNG writer load when
  they are first needed (D-048).
- Much smaller: 1.8 MB instead of 2.5 MB. The tool icons lost their editor
  data (D-033), the libraries are minified and without parts nobody used
  (D-050). Everything looks and works the same.
- Project News: every entry lists all changes of its version, short,
  each point with an emoji and a bold lead (D-043).

### Security
- A damaged TIFF no longer freezes the tab; a file that claims a giant
  picture is refused at once (D-049).
- An update is installed only when every file belongs to it.

### Fixed
- A picture with a pasted draw.io or Mermaid SVG can be saved.
- Autosave goes on after one save that failed, and works with a damaged
  link.
- With Brave's fingerprinting protection on, fills, text and saved palettes
  could get a color one or two steps off the chosen one.

### In progress
"Just", the Windows 11 style interface, still behind its developer flag
until 2.0.0:
- A text bar (font, size 5-1638, bold, italic, underline, strikethrough,
  alignment, Background fill), shown with the Text tool (D-044).
- Edit colors with a spectrum, hex, RGB and HSV fields, basic and custom
  colors. Custom colors are kept after the app is closed (D-044).
- Smoother zoom on slow computers; less memory below 100 %.
- Selecting and typing no longer change how the picture looks at zooms
  like 21 % or 130 % (D-037), and the dashed line stays clear.
- Tooltips show in dialogs too.

## 1.7.0 - 2026-12-21

The first version with a GitHub release (D-041). GitHub Pages starts when
the repository goes public (D-038).

### Added
- About: new texts, links to Feedback (GitHub issues), the GitHub page
  and the Privacy Policy; "Donate - coming soon".
- `PRIVACY.txt`: the Privacy Policy, a local file that works offline. It
  says exactly what GitHub receives on GitHub Pages copies and what the
  Brave fingerprinting check does.
- Project News lists every version since 1.0.0 (D-042).
  The 1.0.0 entry now lists what that version changed against JS Paint.

### Changed
- Big pictures: no freeze after each stroke, autosaves read the picture
  in a background Worker, big brushes paint faster, and full screen
  (View Bitmap) shows the picture at once.
- Autosave waits at most 10 s for a held pointer, then saves.
- Print prints only the picture, without the browser's header and footer.
- A theme change shows the new look only once it is fully styled.
- A reload keeps the selection.
- The "NEW" indicator in the status bar names the latest version and
  stays until Project News is opened (it used to go after 15 days), for
  new users and after every update (D-042).

### Fixed
- Keyboard shortcuts no longer act on the picture while a window (About,
  History, Manage Storage, Attributes, Stretch and Skew, a message box) or
  a text field has the focus: Ctrl+Z, Delete, Ctrl+A, "+" and "-" belong
  to the window there.
- View Bitmap closed again before full screen began (e.g. F11 pressed
  twice quickly) showed "Internal application error".
- Crop of a free-form selection is white outside the shape.
- Invert Colors keeps a free-form selection's outline.

### In progress
- "Just", a Windows 11 style interface (D-036, D-037), behind a
  developer flag until 2.0.0.

## 1.6.0 - 2026-12-12

Optimization pass (D-033): faster with big images, smaller, same behavior.

### Changed
- Big PNG files open much faster: decoded natively by the browser, and
  opening reads no pixels back (a 3840x2160 PNG shows in ~170 ms instead of
  ~650 ms, with no long freezes).
- Autosaves are stored in IndexedDB instead of localStorage, so big images
  are autosaved too instead of showing "Storage Error". Autosaves from
  earlier builds are not carried over (D-034).
- File > Manage Storage lists the newest autosave first.
- Rarely used libraries (TIFF, BMP, palette formats, fonts list, file
  saving) load on first use. With the rest of the pass: start ~20 %
  faster, ~10 MiB less memory.
- Smaller app: the message box sound is Opus instead of WAV, and the PNG
  images are recompressed losslessly (-182 KB in all).
- jQuery 3.8.0 (security fixes) and pako 2.2.0.

### Added
- A "Fingerprinting Protection" message at start when Brave's
  fingerprinting protection alters canvas reads: it explains the noise and
  how to allow it for the site. OK shows it again at the next launch;
  "Don't show again" turns it off.

### Fixed
- The Close button of the Fonts window could show "Ã—" in Modern Dark;
  the theme stylesheets are now plain ASCII.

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
