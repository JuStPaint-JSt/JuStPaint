# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q93) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**Just UI** (until it becomes the default): DevTools > Console,
`localStorage["jspaint dev just"] = "true"`, reload, Extras > Themes > Just
Light.

## Open

**Q94 After Q90-Q93 (D-056, D-057, D-059).** Just next to the VM. (1) File, Edit,
View and the canvas menu: the icons, "Thumbnail" and "Copy visible layers" above
all. (2) Right click on the canvas several times, with the menu open too. (3) A
shape right after a start; then "No outline" and "No fill" together, draw it,
Ctrl+Z. (4) Select Color 2, Color picker, left button. (5) File > Open a `.txt`
file; File > New after drawing. -> (1) As big as in Windows 11. (2) It slides in
every time. (3) 5 px; empty, and Ctrl+Z takes back what was before it (the frame
with handles comes in v2.1). (4) Color 2 changes, the tool before comes back. (5)
The new error and message sounds.
Questions for the VM: with Color 2 selected, which color does the **right** button
of the Color picker set? And a right click on a color of the palette?

**Q95 Text styles per selection (E7, D-045).** Just next to the VM, Text tool.
(1) Type two lines; select a word: Bold, another size, font, a color from the
palette, one from Edit colors. (2) Nothing selected: Italic, type on. (3) Ctrl+A
over mixed text: the bar. (4) Ctrl+Z to the very beginning, Ctrl+Y back, also with
the arrows in the menu row. (5) Copy formatted text from LibreOffice Writer and from
a web page, Ctrl+V; Ctrl+Shift+V. (6) Drag a selected word to another place. (7) Click
beside the box; Ctrl+Z. (8) Phone: type with the keyboard's suggestions, choose a
word, make it bold. (9) With a box open, change to a Windows 98 theme. -> (1, 2)
Only that text changes; the line grows with its biggest letters. (3) A field with
several values is empty. (4) Letter by letter. (5) Fonts that are installed, sizes,
colors, bold...; no pictures, no links; the second one plain. (7) The picture shows
exactly what the box showed. (8) Nothing doubled or lost. (9) The text goes on the
picture as it looks.
Questions for the VM:
1. Black text, then a red word, Color 1 black again: put the caret into the red word.
   Does Color 1 turn red by itself?
2. Two lines (Enter between them), the caret in the second: Align right. Do both lines
   move, or one?
3. Type "abc", Ctrl+Z three times, and once more: does something before the text box go?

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
