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

**Q110 For the VM: is it lighter than Windows 11 Paint? (D-069)** Two numbers for the README, and a recording:
1. Settings > Apps > Installed apps > Paint > ... > Advanced options: the app's size. (Ours: 1.8 MB.)
2. Task Manager > Details, column "Memory (private working set)": Paint, empty, 30 seconds after
   its start; then JuStPaint installed in Edge, the only window open: the sum of all `msedge.exe`.
   (The whole comparison: `MEASURE.md` 2.)
3. For the welcome window (D-076): a screen recording in the VM, `captures/reference/start.webm`.
   Paint, started from the Start menu and closed, 3 times; then JuStPaint installed in Edge, the
   same way, 3 times, all Edge windows closed before. I count the time from the click to a window
   one can draw in. (Both on the same machine: only that is a fair comparison.)

**Q111 README and About (D-069).** Read them as a friend who asks "what is it, and why?":
1. GitHub, the README down to "Install": one sentence, three points, Just with what it lacks, the
   thanks to JS Paint (your story in it is a draft from your words) -> say what to change.
2. The app: Settings > About, and Help > About Paint in the classic look -> three new lines.
3. The old i7 laptop: draw, zoom, Fill -> smooth, as the README says.

**Q112 The tools after the clean-up (D-063 Am. 3).** All should look and feel as before:
1. Classic Light, then Modern Dark: the options under the Tool Box of every tool; press the
   button on one brush and glide over the others -> the choice follows, the pictures are right.
2. A big photo, both interfaces: Free-form select -> the path in inverted colors, the cutout
   and the hole follow it; the eraser with the right button; the Magnifier in Classic Light ->
   no freeze at the start.
3. Pick black with the Color picker, open Edit colors -> #000000.
4. Just: type a text and, without clicking outside, Rotate right -> the text is on the
   picture, turned with it. The same with a polygon you have not finished.

**Q113 For the VM: how today's brushes draw (D-070; for v2.1, not needed for 2.0.0).** In Windows
11 Paint, saved there as PNG (File > Save as; no screenshot: I need the exact pixels):
1. `captures/reference/brushes-1.png`: a new white picture, 1600 x 1000, Color 1 black. One row for
   each brush of the list. In a row four times, with the Size slider at its lowest place, then at
   about 10, 30 and 80 px: one click, a slow slanted line, a quick wave.
2. `captures/reference/brushes-2.png`: the Pencil, a Line, a Curve, an ellipse and a triangle, each
   at 1, 3, 8 and 30 px; the eraser over a black patch; the Brush in red across a blue patch.
3. `captures/reference/shapes-1.png`: each of the 23 shapes, outline only, 1 px, dragged about 200 px
   wide and 150 px high. `shapes-2.png`: the same with Thickness 8 px and Solid fill in another color.
4. Tell me: the size the slider shows at its lowest place for each brush; the lowest value of the
   Opacity slider; whether it is there with the eraser; whether it remembers a value for each tool.

**Q115 What the audit fixed (2.0.0).** Both interfaces, unless said otherwise:
1. Select a part, drag it, drag it again, nudge it with an arrow key; wait 2 seconds, reload -> it
   is where you left it.
2. Image Properties > Transparent, then File > New -> the eraser leaves white, not see-through.
3. Save As > 256 Color Bitmap, draw, Ctrl+S -> it stays a 256 color bitmap.
4. Classic Light, Edit Colors: add two custom colors, a click on a basic color between them ->
   both are there. Alt+B and Alt+C go to the two lists.
5. Modern Light: Alt+E, then the arrow keys -> the item you are on is marked.
6. Everything else in both interfaces looks and works as before: this release has 970 lines
   less code than a day ago.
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
