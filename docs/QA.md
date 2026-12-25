# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q123) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`,
Q94-Q95: `git show ef6ffea:docs/QA.md`, Q96-Q98: `git show 299a2d9:docs/QA.md`,
Q99-Q101: `git show 929e72c:docs/QA.md`, Q102-Q104: `git show 12ac893:docs/QA.md`,
Q105-Q115: `git show a817dc3:docs/QA.md`, Q116-Q117: `git show 34becf2:docs/QA.md`,
Q119, Q122-Q123: `git show 66ea81d:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**A first start**, without touching your own settings: a private window (Ctrl+Shift+N).

## Open

**Q114 A new shape stays open (D-072).** In Just:
1. Draw a rectangle -> a dashed frame with 8 handles. Drag the inside: it moves; drag a handle: it
   follows at once. Pick another palette color, Fill > Solid fill, another Size -> it changes.
2. Click beside it -> the frame goes, the shape stays, nothing new is drawn. Drag beside it -> the
   next shape. Escape, Delete or Ctrl+Z while the frame is there -> the shape is gone.
3. A line -> a handle at each end, no frame; drag an end, then the line itself. A curve (two bends) and a
   polygon (click its start, or double-click) -> the frame comes when they are finished.
4. The round handle over the frame -> the shape turns with its frame, Shift: by 15 degrees; then resize it
   by a side -> the side across stays. An oval, a star, a polygon; at 50 % and 300 % too.

**Q118 The brushes as in Windows 11 Paint (D-070 Am. 1, D-071 Am. 1).** Just, next to Paint in the VM:
1. Calligraphy brush and pen, 30 px, a click and a wave -> a thin slanted line, sharp edges, as in
   Paint. (After a click without a move ours leaves its line, Paint nothing.)
2. The Brush at 1, 3, 10, 80 px, a click and a wave, at 1000 % -> the same soft edge.
3. Airbrush: hold still at 10, 30 and 80 px -> an even round spot, filling as fast as in Paint (much slower than
   before at 80 px: is that all right?); the Size slider at the bottom -> 4 px.
4. Opacity: 30 % for the Brush, 60 % for the eraser, change tools -> each has its own. 0 % -> nothing is
   drawn.

**Q120 History in Just (D-075).** Draw a few things, undo three of them, draw something else; Edit > History:
1. Every step with a small picture of what it changed; what you undid and left behind stands on a line
   of its own, paler. A click or the arrow keys -> the picture as it was then; the mark glides there.
2. Draw while the window is open -> the new step slides in at the end.
3. Both themes; a big photo with many strokes -> opens at once, scrolls smoothly.

**Q121 The welcome window (D-076).** A private window (Ctrl+Shift+N), so your settings stay:
1. The first start -> the logo comes in, the bars race. **Just Paint!** closes it. Reload -> not again.
2. Settings > About > Take the tour -> every page: is the text right, does the picture show it? The words are in
   `app/src/just/just-welcome.js`, in Polish in `app/localization/pl/localizations.js`.
3. The old laptop -> the animations are smooth.

**Q124 Recent drawings (D-079).** In Just:
1. Open two or three pictures one after another, draw on one, File > New > Don't save. File > Recent -> all
   of them, the newest first, each with a small picture, its name and the time. A click -> the drawing as it
   was, with its name in the title.
2. Edit > History -> "Earlier drawings" under the steps; a click opens one, and the one you left takes its place.
3. A second window: the drawing that is open in the first one is not in its list.
4. Settings > General > Remember recent drawings: Off -> File > Recent is gray; On -> it fills again
   with what you open from now on. File > Manage Storage still has everything.
5. Two quick clicks on two drawings under "Earlier drawings" -> the second one opens, the first one is still right.
6. Drawings from before this version are not in the list (only in Manage Storage): is that all right?

**Q125 Textures for outlines and fills (D-080).** Just, next to Paint in the VM:
1. A shape, Outline > Crayon, Marker, Oil brush, Natural pencil, Watercolor brush, 8 px -> the same character as in
   Paint; the corners are clean. The same with a line, a curve, a polygon.
2. Fill > each of the five, with and without an outline -> short strokes from left to right, cut off at the shape.
   Without an outline the left button fills with Color 2, the right one with Color 1, as in Paint.
3. Switch the lists while the shape is still open -> it changes at once. Turn it -> the outline goes with it.
4. A big photo, a shape over all of it, the old laptop -> it still follows the pointer.

**Q126 Turning a selection (D-081).** In Just:
1. Select a part of a picture, drag the round handle -> it turns with the pointer; let go -> the frame stands as it does.
   Shift -> by 15 degrees. Turn it a few times and back -> as sharp as before.
2. Then move it, resize it by a side, Ctrl+C and Ctrl+V, Flip, click beside it -> what you see is what you get.
3. A free-form selection -> its dashed outline turns too. At 50 % and 300 %.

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
