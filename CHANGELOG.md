# Changelog

JuStPaint versions (D-016). Each release also gets a Project News entry in
`app/index.html` - that is what users see in the app (D-007). The upstream
JS Paint changelog stays in `app/CHANGELOG.md`.

## Unreleased

## 3.3.0 - 2026-12-31

### Added
- **Just: Remove background** (D-105), under Crop and in the canvas's menu, as in Windows 11 Paint but without AI: one click, and the plain background of the
  selection or the layer is transparent, with a soft edge. It decides by itself how much to take, and what is a hole (the inside of an "o") and what a white
  part of the drawing (a page, an eye).
- Donate leads to GitHub Sponsors: in About, in Settings, on the first page of the welcome window and, as in JS Paint, in the Extras menu.

### Changed
- **Just:** the bars in the welcome window show the start with the browser running and, in a lighter color, with none running.

## 3.2.0 - 2026-12-28

### Added
- **Just: the open shape shows what the pointer rests on** (D-100), as in Windows 11 Paint: an outline, a fill, a size or a color, at once and without a
  click. Off it again, the shape is as it was.
- **Just on a phone:** Layers is the seventh button of the toolbar.
- **Save writes into the file you opened** (D-102) and no longer downloads a new copy: in the installed app for files opened with "Open with", in Chrome and Edge also
  after File > Open, Save as or a drop. The browser asks once whether the app may change the file. If the file was changed elsewhere meanwhile, the app asks first.
  A file with more in it than one picture (a TIFF with pages, an animated PNG or WebP, a camera's raw file) is never written over: Save makes a new one.
- **Just:** Open and Save as are the system's own windows in Chrome and Edge.

### Changed
- **Just: What's new is the window of Windows 11 Paint** (D-099): all versions on the left with their dates, on the right the chosen one with a picture of
  what was new in it. The arrow keys go through them; on a phone they are a row to swipe. "Check for updates" is under the list.
- Project News: the versions have their names, and dates are DD.MM.YYYY.
- **Just:** an open shape follows the selected color, as in Windows 11 Paint: with Color 2 selected its outline has that one, and the fill has Color 1.
- PNG files are packed by the browser itself: photos get up to a third smaller, and it is less work for the processor.
- File > New, Open and Recent no longer pack a big picture again that is stored already.
- Manage Storage no longer fills up with empty pictures, one for each start.
- The installed app is smaller, though it has more in it.

### Fixed
- **Just on a phone:** a text box can be moved and resized with a finger (D-101): drag it anywhere, also in the text. A tap there sets the caret, a long
  press selects. Most presses on its frame and handles did nothing.
- **Just on a phone:** in Brave with its address bar at the bottom, the toolbar stood partly under that bar when the address had been typed, until the
  phone was turned.
- **Just on a phone:** the text bar stood over Settings, and the hidden sliders took taps meant for them.
- **Just:** "Recover Document" came up in a new drawing with layers after a new size, Merge down or Select all, though nothing was lost, and the autosave
  waited until it was closed.
- A picture saved with Ctrl+S got the name of another drawing if that was opened before the file was ready.
- After Save as and a reload a drawing was "Untitled" and not saved; it keeps its name.
- What was selected or typed while Save As was open was missing in the file; a selection left a hole.
- **Just:** History shows a fitting icon, not a clock, for the newer shapes, Stretch, Skew, Rotate, Clear Selection, Save As and changes to a selection.
- **Just:** with Animations off the arrow of an open list in Settings no longer turns.
- A drawing open in two windows no longer loses its newer version when the other window leaves it.
- A phone printed the names of its toolbar under the picture.
- A submenu could open in the corner after Escape had closed its menu.
- A drawing with layers saved as one picture stayed in memory, with all its history, after another one was opened.

## 3.1.0 - 2026-12-28

### Added
- **Just opens and saves Paint projects, `.paint` files with all layers** (D-098), and Windows 11 Paint opens ours. File > Save as project (Ctrl+Shift+S);
  "Save as flattened image?" offers it, too. Unlike Paint, a project saved here remembers which layers were hidden and which one was active. The Classic
  interface opens a project as one picture. The installed app is offered for `.paint` files, too ("Open with").

### Changed
- **Just:** Ctrl+Shift+S is Save as project, as in Windows 11 Paint; F12 is Save as.

### Fixed
- **Just:** Ctrl+S in a picture opened with "Open with" asks before it saves layers as one picture, as Save as does. It said nothing.
- **Just:** a layer added to a new, empty drawing brought up "Recover Document", though nothing was lost.
- **Just:** the layers leave over the picture, to the right, as they came. They went under it: gone at once, then a strip of them at the window's edge.
- **Just:** closing goes smoothly in three more places: History keeps its small pictures until it is gone, the dimming behind the tour fades, and "Active
  layer hidden" slides back up.

## 3.0.0 - 2026-12-27

### Added
- **Layers in Just** (D-094, D-095), as in Windows 11 Paint: the button at the end of the toolbar opens a panel with a small picture of each layer and
  the background under them. Add, hide, duplicate, merge, move (also by hand) and delete them; every tool draws on the one you chose. Undo goes over
  all of them, the autosave keeps them, and a file gets them in one picture. Edit > Copy visible layers works now.
- The panel comes in from the right edge while the picture glides aside, and tiles glide to their new places (D-095 Am. 1).
- **Just has the keys of Windows 11 Paint** (D-097): S, I and Z pick Select, Color picker and Magnifier; Alt+arrows resize a selection or an open shape;
  Space puts it down; Shift at a corner keeps the proportions; the Pencil draws straight lines with Shift; Ctrl+C and Ctrl+X take the whole picture when
  nothing is selected. In a text Ctrl+L, E and R align, Ctrl+Shift+> and < change the size, and Ctrl+S, F12 and others work. Page Up, Page Down, Home
  and End move the view.

### Changed
- **Just:** Escape takes a selection back, with all that was done to it, and an open text; Ctrl+Y brings it back. It put them down on the picture, as Enter
  and Space do now.
- **Just:** Ctrl with + and - on the main keyboard zooms. The numpad's change the size, as before.
- **Just:** Ctrl+Shift+N adds a layer. It cleared the picture.

### Fixed
- What you cut or copy is in the clipboard at once. After Cut it could take a second or longer, and a quick Ctrl+V pasted what you had copied before.

## 2.5.0 - 2026-12-27

### Added
- **Just on a phone** (D-090): the toolbar is one row at the bottom, for the thumb, with a row of options for the tool in use over it: size
  and opacity, outline and fill, cut, copy, paste and crop, the text bar, or the zoom. Lists open over both, as wide as the
  screen. On its side the toolbar stands at the edge. What's new is in Settings, Android's Back closes lists, menus and windows first.
- **Just, on every touch screen** (D-093): one finger draws, two move and zoom the picture smoothly, and never both. What is drawn stays when the second one comes. A pen draws while the palm
  lies on the screen. The handles are easier to hit, a tap with the Text tool opens a text box, and a polygon closes near its start.
- **On a phone** a polygon has buttons to finish it or throw it away, shapes have one that stands for Shift, and Invert color is under Image.

### Changed
- A phone starts in Just, not in the Windows 98 interface. Whoever chose a theme keeps it.
- **Windows 98:** Extras > Themes > System keeps the look in use (D-092): from a Classic theme it follows the system with Classic
  Light and Dark, from a Modern one with Modern Light and Dark. It always went to Modern.
- **Just:** Settings > Classic interface has "Classic - follow the system setting" (D-092 Am. 1). It was Modern.

### Fixed
- What's New and History stay open where they are when you go from Just to a Classic or Modern theme, or back (D-091). History
  closed, and What's New lost its header for good.
- **Just:** a small picture stays in the middle when the window gets smaller. It stood at the right edge, or beyond it.
- Undo to before the picture was made transparent: it is an opaque one again. The eraser and moved selections left holes in it.
- With a finger: a tap on Save as, Print, Recent, Import or Zoom opens their list. It also chose what came up under the finger:
  printed, or opened another drawing.
- With a finger: moving or zooming the view no longer counts as a change to the picture.
- With a finger: a pinch no longer takes the last point of an unfinished polygon or curve, puts the Color picker away, or marks a saved
  picture as changed after Fill. A pinch after a pen begins where the view is.
- The keys stay with the picture when an open History changes its look with the theme.
- A drawing with layers, from a later version, opens as a copy with all of them in one picture, and the drawing itself is not touched.
- **A lost picture comes back** (D-096): when the graphics driver restarts, or Android takes the memory of an app in the background, the canvas went
  blank, and the next stroke replaced the autosave too. Now the app starts again by itself, with the drawing as it was.

## 2.2.0 - 2026-12-27

### Added
- **Just:** a text box has the round handle, as in Windows 11 Paint (D-087): turn it, and go on typing at
  that angle. With Shift it turns by 15 degrees.
- **Just:** Project News starts with a header (D-088): which version you have, and "Check for updates". If a
  new version is waiting already, it says so without asking the server. The versions are cards now.

### Fixed
- **Just:** with a picture higher than the window, after "Automatically hide toolbar" a dragged selection
  jumped by the height of the toolbar. The same in the Windows 98 interface after View > Tool Box or Color Box.
- **Just:** in a window 380 to 725 pixels wide the status bar always fits. Its "+" went over the edge, and reaching
  it with Tab moved the whole app sideways.
- **Just:** a shape or a selection does not jump when its round handle is pressed beside the middle.
- Saving in the moment after typing (giant letters, a slow computer) left the last letters out of the file.
- **Just:** the welcome window fell apart for a moment as it closed: its parts stood side by side
  while it faded out.

## 2.1.0 - 2026-12-26

### Added
**A welcome window** at the first start in Just, with a short tour of what it can do (D-076). Again:
Settings > About > Take the tour.

**History in Just** (D-075): every step in one list, with a small picture of what it changed; steps you
undid and left behind stand on a line of their own.

**File > Recent in Just** (D-079): the last ten drawings that were open here, each with a small picture. The
History window has them too, as "Earlier drawings". They are the app's own copies, so they open even if the file is
gone. Settings > Remember recent drawings turns it off and empties the list; then nothing of it is loaded.

**Settings > Ask about unsaved drawings** turns off the question at the start (D-074 Am. 2). The
drawings stay in File > Manage Storage either way.

**Just**, as in Windows 11 Paint:
- The Brush has soft edges. Everything else and the Windows 98 interface keep their sharp ones.
- **Oil brush, Crayon, Marker, Natural pencil and Watercolor brush**, with textures of our own. Every brush
  keeps its own size and Opacity.
- The Calligraphy brushes write with a thin slanted line, the Airbrush sprays evenly over its
  circle, as densely as there, and goes down to 4 px.
- The Opacity slider works, for the pencil, the brushes and the eraser. Each remembers its own.
- A new shape stays open to changes until a click elsewhere: move it, resize it, give it
  another color, outline, fill or size, or turn it with the round handle over it (Shift: by 15 degrees).
  Escape, Delete or Ctrl+Z take it away. A line has a handle at each end. Curves and polygons do the same
  once they are finished.
- A curve bent once follows the pointer more closely, as there. The Brush starts with 3 px, the Airbrush with 8.
- A round handle over a selection turns it. Its handles show the new size at once, also when it is turned.
  Always from the original pixels: made small and big again, nothing is lost.
- Outlines and fills with a texture: Crayon, Marker, Oil brush, Natural pencil and Watercolor brush.
- The other 17 shapes: triangles, diamond, pentagon, hexagon, arrows, stars, callouts, heart
  and lightning, with the outlines of Windows 11 Paint.
- A shape without an outline is filled with the other color: Color 2 with the left button.
- Line, Curve, Oval and Polygon are drawn as there, nearly to the pixel, and much faster when they are thick.
- The Rounded rectangle has its corners: 1/6 of the sides. The middle of every outline lies on the box you
  drag.
- A new picture is called "Untitled".

### Fixed
- **Privacy:** the server was asked for updates after every pause while drawing (once for each autosave), so it could see
  roughly when you draw. Now only the browser's own check at a start is left; `PRIVACY.txt` says how to have none at all.
- **An open text box takes much less memory** (D-085): with 8 letters of 1638 pt the browser's graphics memory goes from
  1.35 GB to 0.23 GB. Text higher than 65535 px did not get on the picture at all.
- **Saving a PNG no longer stops the app** (D-086): a photo of 3000x2000 froze it for 0.5 s, 1.4 s on a slow computer. The file is the same.
- Fast typing keeps up: what is typed while the text is being drawn is drawn together (30 letters at once in a long text: 2 to 4 times
  sooner on a slow computer), and in a text with many styles a letter costs a quarter less.
- Just: a font size that is typed (16, 163, 1638) is one step of Undo, not three.
- A stroke made while a file was being written disappeared, and the drawing counted as saved.
- Save As > 16 Color Bitmap wiped a picture with an odd width; many other BMP files opened with wrong colors or without a row.
- A transparent picture saved as JPEG or BMP is white where it was transparent, not black.
- Transparent selection: putting it down erased the color it leaves out; Undo and Redo lost it; it did nothing to a
  pasted picture.
- Invert selection could make parts of an opaque picture see-through.
- Redo brings a selection back where the arrow keys had moved it. Dragged upwards it takes as many rows as downwards.
- After Undo past "Make Opaque" the picture is a transparent one again: saved as JPEG it was black there.
- Edit > Undo with text in an open box takes the text back, not the step before it too.
- CMYK TIFF files are not transparent any more; two kinds of TIFF that opened as garbage are refused.
- Just: after a slider was moved with the mouse, Ctrl+Z, Delete and the tools' letters did nothing.
- Ctrl+Z while the mouse button is still down takes back only what is being drawn; Ctrl+A no longer loses it.
- Just: the size shown beside the slider after Ctrl+"+" goes away again.
- **Text in an open box** was in no autosave, and the app closed without a question about it. Redo, or a step in
  History, threw it away.
- Just: letters typed after a click on a scroll bar or a visit to Settings go on with the text; they picked tools.
- Pasted tables keep their rows where cells are empty. One control character no longer makes a whole text vanish (classic interface).
- Just: Enter on a button of the toolbar works on the selection; it hit the whole picture. Custom rotation opens at
  the angle; Enter mirrored the picture.
- Just: the size of a brush with a texture can be changed during a stroke without losing a part of it. A stroke stays visible
  when you zoom while drawing it. A finger or a palm no longer draws a line to itself beside a pen or the mouse.
- Just: Image Properties with an open shape damaged the step before.
- Just in low or narrow windows: the zoom list, the welcome window's buttons and the text bar stay in reach.
- Just: with "Automatically hide toolbar" the text bar no longer covers the toolbar; Alt+F opens no menu over Settings;
  Escape in the zoom field takes the typed number back; no dashed line at the edge of a picture at 75 % and the like; the
  status bar shows the size of a selection; dates in the app's language.
- A drawing in the autosave could be overwritten: by the one that was open before, when another one was opened
  before it had loaded; by an old question that was answered late; or from a second window.
- The autosave goes on after the window "Recover Document" was closed, and after room was made in a full storage.
- The last stroke before the window is closed is kept also on big pictures.
- Ctrl+S on a file that was opened with the app counts as saved.
- Just: the History window gives the pictures of its steps back when it is closed.
- Just: a long title of a message box was cut off at the window's edge.
- A reload keeps the drawing's name and format; it became "Untitled", a PNG.
- A submenu too low for the window moves up.
- A closed window (Settings, About, a message box) stayed in memory, and listened, for as long as the app was open.
- Manage Storage: the drawing that is open in this window says "Already open"; its link opened it a second time.

## 2.0.0 - 2026-12-24

**Paint++** (D-062).

### Highlights
**JuStPaint opens in Just, an interface made after Windows 11 Paint**, light or dark as
your system. Two things Windows 11 Paint cannot do:
- **Custom colors stay.** The colors you make in Edit colors are still there after
  you close the app; Windows 11 Paint forgets them.
- **A Magnifier that gets there.** By 25 points per click (by 10 under 50 %, by 50 from
  600 %): from 100 % to 200 % in 4 clicks instead of 10.

The Windows 98 interface has not gone: Settings (the gear) > Classic interface, and back in
Extras > Themes. If you chose a theme before, it stays. A phone still starts in the
Windows 98 interface, as Just needs a mouse and a wide window (D-067).

### Added
**Just** (until now a preview behind a developer flag):
- Toolbar, tools, shapes, sliders, menus, canvas menu, rulers, gridlines, status bar, full
  screen, windows, icons and shortcuts as in Windows 11 Paint. The toolbar folds into
  buttons in a narrow window. What does not work yet (layers, more brushes and shapes,
  opacity) says "Coming soon!".
- The selected color, Color 1 or Color 2, is the main one: the left button draws with
  it, the right button with the other. The eraser leaves white, its right button turns the
  selected color into the other one.
- Text: font, size, color, bold, italic, underline and strikethrough belong to
  the selected letters, or to what is typed next, and can be mixed in one text
  box. Ctrl+Z takes back letter by letter. Pasted text keeps its formatting;
  nothing else of the copied page gets in.
- Edit colors with a spectrum, hex, RGB and HSV fields, basic and custom colors.
- Image Properties and Resize and Skew check what is typed at once: a red frame around
  a wrong value, a gray OK.
- Smooth zoom around the cursor, also of big pictures and on slow computers; the
  Magnifier zooms out with the right button.
- Animations as in Windows 11 (Settings > Animations turns them off). They cost little: the
  page sleeps while the graphics card moves things.
- Message boxes with sounds of KDE's Ocean theme.

**A drawing you closed without saving is not lost** (D-074): the next start asks whether to open
it, in both interfaces. "Start new" deletes nothing: it stays in File > Manage Storage.

"Transparent selection" in Just leaves out the color that is not selected, as Windows 11 Paint does.
Smooth zoom works on every display scale.

**Polish everywhere** (D-068): all of Just, and the windows and messages of both interfaces
that were in English until now (Save As, History, Manage Storage, Recover Document, the
Clipboard). The language is in Settings > Language, in the Windows 98 interface in Extras.

### Changed
- The title bar of the installed app has the color of the theme (it was always navy), from the first
  moment.
- Faster on big pictures: Invert color up to 6 times, Fill of a small area 4 to 5
  times, of the whole of a big one 2.7 times (3000x2600). Undo keeps only the part that Fill
  changed.
- No more freeze when Free-form select, the color eraser, the Color picker or the
  Magnifier of the Windows 98 interface starts on a big picture (0.2-0.3 s at
  4096x3072, now up to 0.03 s).
- Smaller: about 50 KB less code in the engine and the Windows 98 interface, without a
  change in what they do.
- Selections and text boxes leave the memory when they go: a selected 3000x2000 picture
  left 48 MB behind every time.
- The links in About and the Privacy Policy lead to the project's new home on
  GitHub, `JuStPaint-JSt/JuStPaint`.
- The About window is called "About JuStPaint", in both interfaces.

### Fixed
- The last stroke before the window is closed or reloaded is in the autosave. It was lost when that
  came within a second, with a big picture within more.
- Linux: a middle click on the picture no longer tries to paste what is selected elsewhere, which
  gave an error message.
- After a middle click on the picture, Rotate, Flip, Resize or Invert color no longer forget what was
  done since.
- Text: typing goes on after a zoom button and after the box is moved or resized (Just: the
  letters picked tools); a size that was typed counts also without Enter; Escape while a new box is
  drawn keeps the text before it.
- Delete, Escape or Ctrl+Z while a selection is dragged ends the drag. A touch that the system
  takes away ends the stroke.
- Resize and Skew gives exactly the size that was typed (57 px could become 56); a decimal comma
  works in every field; the Attributes of the Windows 98 interface refuse a size no picture can have.
- Just: Escape that closes Settings leaves the selection alone; Outline and Fill show what the
  shapes really draw; Fill with a tolerance of 50, 90 and 100 % reaches its limit.
- A browser set to "pl-PL" gets Polish.
- Fill, a selection, and a new size in Image > Attributes no longer change other pixels by a
  step when the browser adds noise to what a page reads (Brave's fingerprinting protection),
  and the Color picker picks the exact color: black could become #000100.
- Flip, Rotate, Resize and Skew and Invert color keep the text that is being typed and the
  polygon that is being drawn; both were lost.
- Rotating a see-through picture by any angle keeps its opacity.
- A selection that was moved, nudged, scaled or smeared is still there after a reload, where
  you left it, not where it was cut out.
- A picture saved as a 256, 16 or 2 color bitmap keeps that format the next time you save.
- A new picture after a see-through one is white again, not see-through.
- Undo while a selection or a text box is being dragged out leaves nothing of it behind.
- Image > Attributes in centimeters: OK without a change no longer changes the size.
- Convert to Black and White: Cancel right after a move of the slider cancels.
- Edit Colors of the Windows 98 interface: a new custom color no longer replaces the last one,
  Alt+B and Alt+C go to their list, and the window leaves nothing running when it is closed.
- A WebP picture is known by its content: one without an extension could not be saved, one
  called .jpg was taken for a JPEG.
- The Modern themes show which menu item the arrow keys are on.
- After a pan with two fingers Redo still gives what was undone before (the Fill tool).
- A start with a slow connection: the picture is no longer shown at 10 % (Just) or with
  parts in the wrong places.
- A tool's letter key does nothing while you draw (Just); Delete or Escape while a selection
  is being resized leaves nothing behind; no "-Infinityx-Infinity" in the status bar after a
  polygon.
- Classic Dark: links (About, Project News, the news indicator) can be read;
  they were dark blue on black.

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

## 1.0.0 - 2026-12-10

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
