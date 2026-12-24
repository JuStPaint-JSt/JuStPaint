# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q115) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`,
Q94-Q95: `git show ef6ffea:docs/QA.md`, Q96-Q98: `git show 299a2d9:docs/QA.md`,
Q99-Q101: `git show 929e72c:docs/QA.md`, Q102-Q104: `git show 12ac893:docs/QA.md`,
Q105-Q115: `git show a817dc3:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**A first start**, without touching your own settings: a private window (Ctrl+Shift+N).

## Open

**Q116 A drawing closed without saving (D-074).** In the installed app, Just and Classic Light:
1. Draw, and close the window with its X right after the last stroke. Start the app -> it asks "Do
   you want to open your last drawing?". **Open** -> the drawing, with that last stroke.
2. Close it again, start -> asked again (it still is in no file). **Start new** -> an empty picture;
   the next start does not ask. File > Manage Storage still has the drawing.
3. Draw, File > Save, close, start -> no question. The same with File > Exit > Don't save.
4. One window with a drawing open, start a second one -> no question.
5. A drawing closed without saving, then a picture opened with Dolphin's Open With -> the picture,
   no question.

**Q117 What your QA found (2.0.0).**
1. The installed app: Just Light, then Just Dark, close, start -> the title bar is dark from the
   first moment. If it still flashes, only then: the browser shows the manifest's color before the
   page is there, and that cannot be changed.
2. The old laptop (the whole new `app/` folder): Ctrl+wheel -> smooth. Fill on 3000x2600 -> about
   half the time of before. Ctrl+Z after it, at once and after 3 seconds -> how long each? If over half a
   second: open `brave://gpu` there and send the first 15 lines ("Graphics Feature Status").
3. The browser's install window -> your description, the picture with your logo and About.
4. Settings > About and Help > About -> the three lines are gone. GitHub, the README -> your
   earlier text; new in it: "Two interfaces" and two sentences on Windows 11 Paint under Performance.
5. Just, Transparent selection on, Color 1 and then Color 2 selected -> a moved selection leaves
   out the color that is **not** selected, as in your VM.

**Q106 For the VM (Windows 11 Paint).** Color 2 red. Draw a red patch and, beside it, a black
one; on both a green dot. Selection > Transparent selection on. Select each patch with some
white around it and drag it onto something blue. What does not come along: the red, the
white, or neither? (Ours: the red, Color 2.)

**Q107 JuStPaint starts in Just (D-067).** The first four in a private window (Ctrl+Shift+N).
1. Open the app -> Just, light or dark as KDE. Change the KDE color scheme -> it follows.
2. Settings (the gear) > Classic interface > Classic Light -> Windows 98. Extras > Themes >
   Just Dark -> Just again. Reload -> still Just Dark.
3. The installed app, Just Light, then Just Dark, then Classic Light -> the title bar is
   light gray, dark gray, navy; at the start it never flashes another color.
4. Your own installed app with the theme you chose earlier -> that theme, nothing changed.
5. (M) A phone, first start -> the Windows 98 interface.

**Q108 Just in Polish (D-068).** Settings > Language > Polski, OK.
1. Everything is in Polish: toolbar, tooltips, menus, windows, Settings (About keeps your
   texts). Say which words to change; the list: `app/localization/pl/localizations.js`.
2. Alt+P, Alt+E, Alt+W -> the menus Plik, Edycja, Widok.
3. Draw, close the window -> the question is in Polish. Save As, Edit > History, File > Manage
   Storage -> Polish.
4. Ustawienia > Język > English -> asks, reloads, English.

**Q109 Lists in a narrow window.** Just, the window about 800 px wide.
1. Shapes > pick a rectangle > Outline, then Fill, then Size -> each list opens at its button (it
   was in the window's top left corner). The same for Image > Rotate and Flip.
2. A text box open, type, open Rotate with the mouse, Escape, type on -> the letters go into the
   text.

**Q114 A new shape stays open (D-072).** In Just, and the last point also in Windows 11 Paint:
1. Draw a rectangle -> a dashed frame with 8 handles. Drag the inside: it moves; drag a handle: it
   follows at once. Pick another palette color, Fill > Solid fill, another Size -> it changes.
2. Click beside it -> the frame goes, the shape stays, nothing new is drawn. Drag beside it -> the
   next shape. Escape, Delete or Ctrl+Z while the frame is there -> the shape is gone.
3. Windows 11 Paint: do the arrow keys move the shape? What does Enter do, and Delete? Does a line
   get the same frame, or only a handle at each end? A curve and a polygon?
**Q118 The brushes as in Windows 11 Paint (D-070 Am. 1, D-071 Am. 1).** Just, next to Paint in the VM:
1. Calligraphy brush and pen, 30 px, a click and a wave -> a thin slanted line, sharp edges, as in
   Paint. In Paint, press and let go without moving at all: does it draw anything? (Ours: the line.)
2. The Brush at 1, 3, 10, 80 px, a click and a wave, at 1000 % -> the same soft edge.
3. Airbrush: hold still -> an even round spot; the Size slider at the bottom -> 4 px.
4. Opacity: 30 % for the Brush, 60 % for the eraser, change tools -> each has its own. 0 % -> nothing is
   drawn. In Paint: do the Calligraphy brushes have an Opacity and a Size of their own? (Ours: the Brush's.)

**Q119 The other 17 shapes (D-077).** In Just, and the last point in Windows 11 Paint:
1. Draw each new shape, from the Triangle to the Lightning -> it looks as in Paint, fills the box
   you drag (Shift: a square), and stays open with its frame as a rectangle does.
2. The right button -> outline and fill swap colors. 21 % and 130 % zoom -> it does not jump when you
   let go.
3. Choose the Heart, then a Windows 98 theme -> the Tool Box is as always, the Rectangle is chosen.
4. Windows 11 Paint, 8 px, Solid fill: a rounded rectangle, a rounded callout and a cloud in a flat box
   (400 x 100) -> are the corners still round, or stretched? An up arrow dragged from the lower right
   to the upper left -> which way does it point? A heart with No outline, and a star of 20 x 20 px
   with 30 px Size -> how do they look? As PNG, please.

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
