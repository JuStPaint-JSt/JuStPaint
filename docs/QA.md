# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q74) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**Just UI** (until it becomes the default): DevTools > Console,
`localStorage["jspaint dev just"] = "true"`, reload, Extras > Themes > Just
Light.

## Open

**Q77 Undo and history (D-047) - first.** Both interfaces, a photo of about
3000x2000 (Fit). (1) 10 strokes with different tools: pencil, a big brush,
airbrush, eraser, a rectangle, a curve, a fill. Ctrl+Z ten times, Ctrl+Y ten
times. (2) Select a part, move it, move it with Shift held (smear), with
Ctrl (stamp), click outside; undo all, redo all. (3) Text, commit, undo,
redo. (4) Rotate the picture, draw a stroke, undo both. (5) Undo five
steps, draw something else, then Edit (Win98: Extras) > History: click
through the entries, also on the abandoned branch. (6) Start a polygon
(three clicks, not closed), Ctrl+Z. (7) Draw 50 strokes; look at the memory
(System Monitor). -> (1)-(5) Every step comes back exactly: nothing missing,
no leftover pieces, no faint noise. (6) The state before; drawing goes on
normally. (7) The memory hardly grows (before: about 1.5 GB more). Moving a
big selection is smooth.

**Q78 Files and saving (D-048, D-049, D-050).** (1) File > Save As in every
format (PNG, JPEG, WebP, TIFF, all four BMPs), open each again. (2) Colors >
Save Colors, Get Colors (Win98). (3) Export a diagram from draw.io as SVG,
Edit > Paste From, click outside, save as PNG. (4) In the installed app:
airplane mode or the server stopped, start it, then (1) again with PNG and
TIFF, and switch between a Just and a Classic theme. -> (1) (2) Everything
opens as it was saved. (3) It is saved, no error. (4) All of it works
offline.

**Q79 Start (D-048).** Start the installed app five times in Classic Light,
Modern Dark and Just Light. -> No flash of a bare canvas or unstyled menus;
the interface appears at once and complete. Then an error message (open a
`.txt` file): with its sound. On the old laptop: does the start feel
faster?

**Q75 (D-037, 2026-12-22) The picture never jumps while selecting.** Flag
on, Just Light, a picture with text or thin lines. At each zoom - Fit to
window (below 100 %), 130 %, 200 %: (1) Select, drag a box, release, move
it, click outside. (2) Free-form Select the same way. (3) Text, drag a box,
type, click outside. (4) Edit > Select all, Escape. -> The picture around
and inside the box looks the same before, during and after; only the dashed
line comes and goes. The line is thin and clear at every zoom, the
free-form path without gaps. Moving a big selection is as smooth as before.
(5) Classic Light: selections as always.

**Q76 (E2) Edit colors (D-044).** Flag on, Just Light, then Just Dark.
(1) Click the rainbow circle. (2) Click and drag in the spectrum, move the
slider next to the preview. (3) Type a hex color, e.g. `#FF8800`; switch
RGB to HSV and change Hue. (4) Click a basic color; click "+" twice with
two different colors. (5) OK. (6) Color 2, rainbow circle, another color,
OK. (7) Close the app, open it again. (8) Draw with Color 1 and Color 2.
-> (1) The window as `just/color-picker.png`, with the active color shown.
(2) (3) (4) Spectrum, slider, fields, preview and the marked basic color
always agree; "+" fills the dashed circles. (5) (6) The chosen color
becomes Color 1 / Color 2 and appears in the toolbar's third row. (7) The
third row and the custom colors are still there. (8) The colors are the
ones chosen. Classic Light keeps its own Edit Colors window. To check in
the VM: does OK add a color to the third row there too, also one the
toolbar already shows? With black chosen, does a click in the spectrum
give a bright color (as here) or stay black?

## Release run

### Installed app
1. (D, M) Install from the hosting address -> own window, "JuStPaint" (phone
   label "JSt"), the paint jar icon in the menu, the task bar and the tab.
2. (D, M) No network (phone: airplane mode), start the app -> it works.
3. (D) A drawing open, deploy a new version, keep drawing; close and reopen
   -> nothing changes while drawing; then the new version with its news (a
   dot on the megaphone, "NEW" in the Win98 status bar), the drawing kept.
4. (D) Dolphin: Open With on one picture, then on two -> one window each.
5. (D) App window: Ctrl+N, Ctrl+R, Ctrl+T, Ctrl+W -> the menus' own
   commands; the window never closes or reloads.

### Everyday work (in both interfaces)
6. (D) A screenshot (Spectacle), Ctrl+V, crop it, rotate it, undo each
   step, save it as PNG, open it in another program -> as expected, the same
   colors.
7. (D) Copy from the app into another program, and back -> works.
8. (D) A photo of 3000x2000 or more: "Open with", fast strokes with a big
   brush and the eraser, at Fit and at 100 % -> shown at once, no lag, no
   pause between strokes; undo exact.
9. (D) Text: several fonts, a long text, the box resized, commit -> the
   picture shows what the box showed.
10. (D) Draw, close the window at once, reopen -> the last stroke is there.
    File > Manage Storage: newest first; Open and Remove work.
11. (D) File > Print -> only the picture, on one page.
12. (D) File > Open a `.txt` file -> the message with its icon and the
    Windows 98 sound.

### Look and feel
13. (D) Every theme, light and dark, one minute each: menus, tools, dialogs
    -> nothing cut off, unreadable or out of place. "System" follows the KDE
    color scheme at once.
14. (D) Just next to Windows 11 Paint in the VM: toolbar, text bar, Edit
    colors, Image Properties, Resize and Skew, Settings, the canvas menu,
    cursors, rulers and gridlines -> no visible difference that is not in
    `JUST-INVENTORY.md`.
15. (D) Just: Ctrl+wheel, touchpad pinch, zoom slider, F11 -> smooth; the
    point under the cursor stays.
16. (D) Just: a narrow window (about 750 px) -> groups fold into buttons
    that open.
17. (D) The old laptop (2nd generation i7): 8 and 15 again -> usable, no
    long freezes.

### Privacy
18. (D) DevTools > Network, "Preserve log", use the app for a minute ->
    only its own address.
19. (D) Brave with fingerprinting protection on -> the notice shows; "Don't
    show again" works.
20. (D) Help > About Paint and Settings > About: version, texts and every
    link -> right.

### Phone
21. (M) Draw with one finger, pan and pinch with two -> no strokes from
    gestures.
22. (M) File > Save -> the file is in Downloads. Close and reopen -> the
    drawing is back.

### Language
23. (D) Extras > Language > Polish: menus, Attributes, Save As, one message
    -> Polish, no mixed texts; back to English.
