# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q101) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`,
Q94-Q95: `git show ef6ffea:docs/QA.md`, Q96-Q98: `git show 299a2d9:docs/QA.md`,
Q99-Q101: `git show 929e72c:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**Just UI** (until it becomes the default): DevTools > Console,
`localStorage["jspaint dev just"] = "true"`, reload, Extras > Themes > Just
Light.

## Open

**Q102 Color 1 and Color 2 everywhere (D-064).** Just, Color 1 red, Color 2 blue.

| Do this | Color 1 selected: left / right | Color 2 selected: left / right |
|---|---|---|
| Pencil, every brush, Line, Curve, Fill, Shift + Fill | red / blue | blue / red |
| Rectangle, Oval, Rounded rectangle, Polygon with outline and fill | red with blue inside / blue with red inside | blue with red inside / red with blue inside |
| The same shapes with only an outline, or only a fill | red / blue | blue / red |
| Color picker, a color of the palette: which circle changes | 1 / 2 | 2 / 1 |
| Text, its caret (Background fill) | red (blue) | blue (red) |
| The brush under the pointer, the Size slider's preview | red | blue |

Then: (1) A polygon with the right button, three corners, then pick the Pencil -> it keeps
the colors it had while drawn. (2) Color 2 selected, File > New -> black and white, Color 1
selected. (3) Hold Ctrl while drawing -> the same colors as without. (4) Color 2 selected,
Settings > Classic interface > Classic Light -> left red, right blue, as always; back in
Just: Color 2 is still selected.

**Q103 For the VM (Windows 11 Paint), nothing to test in ours.** Color 1 red, Color 2 blue,
each once with Color 1 and once with Color 2 selected. Which color is it? (In brackets:
ours now, whichever is selected.) (1) The eraser, left button. (Blue.) (2) The eraser, right
button, over something red and something green. (Red turns blue, green stays.) (3) Select a
part, drag it away: the place it leaves. (Blue.) (4) Drag the picture's edge to make it
bigger: the new part. (Blue.) (5) Resize and Skew, skew 20: the corners. (Blue.) (6) "No
outline", "Solid fill", a rectangle with the left button. (Red with Color 1 selected, blue
with Color 2.) (7) The Text tool, Background fill on, type "abc": the letters, and the
color behind them. (Red on blue; with Color 2 selected blue on red.) (8) Color 2 selected,
then File > New: which circle is selected, and the two colors?

**Q104 The Magnifier from 600 % (D-061 Am. 2).** Just: left clicks from 500 % up, then right
clicks back. -> 525, 550, 575, 600, 650 ... 1000 %, and the same way back.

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
9. (D) Text: several fonts, sizes and colors in one box (Just), a long text, the
   box resized, commit -> the picture shows what the box showed.
10. (D) Draw, close the window at once, reopen -> the last stroke is there.
    File > Manage Storage: newest first; Open and Remove work.
11. (D) File > Print -> only the picture, on one page.
12. (D) File > Open a `.txt` file -> Win98: the message with its icon and the
    Windows 98 sound; Just: no icon, the Ocean sound.

### Look and feel
13. (D) Every theme, light and dark, one minute each: menus, tools, dialogs
    -> nothing cut off, unreadable or out of place. "System" follows the KDE
    color scheme at once.
14. (D) Just next to Windows 11 Paint in the VM: toolbar, text bar, Edit
    colors, Image Properties, Resize and Skew, Settings, the canvas menu,
    cursors, rulers and gridlines -> no visible difference that is not in
    `JUST-INVENTORY.md`.
15. (D) Just: Ctrl+wheel, touchpad pinch, zoom slider, F11 -> smooth; the
    point under the cursor stays. Selecting and typing at 130 % and below
    100 % never change how the picture looks.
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
