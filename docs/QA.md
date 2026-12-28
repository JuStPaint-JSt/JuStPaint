# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q164) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`,
Q94-Q95: `git show ef6ffea:docs/QA.md`, Q96-Q98: `git show 299a2d9:docs/QA.md`,
Q99-Q101: `git show 929e72c:docs/QA.md`, Q102-Q104: `git show 12ac893:docs/QA.md`,
Q105-Q115: `git show a817dc3:docs/QA.md`, Q116-Q117: `git show 34becf2:docs/QA.md`,
Q119, Q122-Q123: `git show 66ea81d:docs/QA.md`, Q114, Q118, Q120-Q121, Q124-Q126: `git show 683b745:docs/QA.md`,
Q127-Q131: `git show c27d56b:docs/QA.md`, Q132-Q135: `git show ec00e4e:docs/QA.md`,
Q136-Q140: `git show bc4652b:docs/QA.md`, Q141-Q149: `git show fde5129:docs/QA.md`, Q150-Q155: `git show e295bcd:docs/QA.md`,
Q156-Q160: `git show 58c164f:docs/QA.md`, Q161-Q164: `git show 61dcd2a:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**A first start**, without touching your own settings: a private window (Ctrl+Shift+N).

## Open

**Q165 (D, M) What's new (D-099).** The megaphone -> the window of Windows 11 Paint: the versions with dates on the left, the chosen one with its
picture on the right. Click a few, then the arrow keys -> the cards slide, each picture shows what was new in that version. Light, dark, a small window.
Phone: Settings > the megaphone -> the versions are a row to swipe. Classic theme: Extras > Project News -> the plain list, as before.

**Q166 (D) The open shape tries on what the pointer rests on (D-100).** Color 2 red, then Color 1 selected again. Draw a Heart, leave it open, open Outline, Fill and Size and move over the entries
without a click, then over the colors of the toolbar -> the shape shows each at once; off the entry, Escape -> as it was; a click keeps it. Ctrl+Z after
that -> one step. On the old laptop, too, with a big shape: no lag. Next to Paint in the VM -> the same.

**Q167 (M) Text with a finger (D-101).** Text, draw a box, type. Drag it by the frame and by the middle of the text -> it moves; the handles -> it gets
smaller and bigger, on the first try. A tap in the text -> the caret goes there. Hold on a word -> it is selected; lift the finger, then hold inside the box for a second and drag -> the box
moves. Two fingers -> the picture zooms. The gear
with a text box open -> nothing stands over Settings; back -> the text is still open.

(Checked by script on the owner's phone, 2026-12-28, all but the two fingers.)

**Q168 (M) Layers on the phone.** The last button at the bottom -> the panel opens; add, hide and choose a layer, close it.

**Q170 (M) The address bar.** Brave with the address bar at the bottom: type the address (not a link) -> after half a second the names under the icons of
the toolbar are whole. (Six of six starts by script.)

**Q171 (D) After the big clean-up:** everything as before. A few minutes in every theme: menus, Edit colors, Resize, Settings, a right click with Select
(each opens at the first click, whole). In Just a Heart, rotate the picture, Ctrl+A, stretch, History -> fitting icons, no clock. Save a photo and a see-through drawing
as PNG, open both -> the same. Start, draw nothing, 3 seconds, File > Manage storage -> no new entry. Open a big photo, File > New, File > Recent -> it is there and opens
as it was. Polish: go through the menus and Attributes -> no English.

**Q172 (D) Ctrl+S writes into the file (D-102), Brave, the installed app** (after it has updated itself).
1. Dolphin: a right click on a PNG > Open With > JuStPaint, draw, Ctrl+S -> the browser asks, "Save changes" -> the file has changed, nothing was downloaded.
2. Draw, Ctrl+S -> no question. Reload (or File > Recent), draw, Ctrl+S -> the same file.
3. Change that file in another program, then draw and Ctrl+S here -> "changed elsewhere", with Save as and Overwrite.
4. Rename the file in Dolphin, then Ctrl+S -> "moved or deleted", with Save as.
5. File > Open, draw, Ctrl+S -> our window and a download, as before (Brave gives no file there).
6. Edge in the VM, Just: File > Open, draw, Ctrl+S -> asked once, the file has changed. F12 -> the Windows window; the name x.jpg -> a JPEG, and Ctrl+S goes on there;
   Escape -> nothing. Classic theme: our own window, as before.

**Q169 (D) While "Save as" is open** select a part of the picture behind it, then Save -> the file is whole. A new drawing with two empty layers, a new
size by a handle -> no "Recover Document".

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
   box resized and turned, commit -> the picture shows what the box showed.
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
    gestures. Paste, crop, write a text, both ways up. Each menu and window can be
    reached; Android's Back closes the open one. With a pen only the pen draws.
22. (M) File > Save -> the file is in Downloads (a phone has no other way). Close and reopen -> the
    drawing is back.

### Language
23. (D) Extras > Language > Polish: menus, Attributes, Save As, one message
    -> Polish, no mixed texts; back to English.
