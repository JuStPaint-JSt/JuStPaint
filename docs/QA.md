# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q160) are earlier scenarios, passed, retired or part of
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
Q156-Q160: `git show 58c164f:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**A first start**, without touching your own settings: a private window (Ctrl+Shift+N).

## Open

**Q161 (D) What leaves, leaves smoothly (D-095 Am. 3).** Open and close the Layers panel, slowly and quickly, with a picture smaller and one bigger than the
window -> it slides out to the right over the picture, nothing flashes at the edge. Close History with some steps in it -> its small pictures stay to
the end. Settings > About > Take the tour, Escape -> the dark behind it fades. Ctrl+H twice -> the yellow bar comes down and goes up.

**Q162 (D) Paint projects (D-098).** Draw on three layers, hide one, choose the middle one.
1. Ctrl+Shift+S -> "Save As" with the type "Paint project (*.paint)" -> a `.paint` file.
2. Ctrl+N, then File > Open, or drop the file on the window -> all layers, the same one hidden, the middle one active. Draw, Ctrl+S -> a project again, and no
   question about flattening.
3. The file in Windows 11 Paint (VM) -> the same layers, all of them shown. Draw there, save, open it here -> what was drawn is there.
4. File > Save as > PNG picture -> the question, with "Save as project file" first.
5. A photo of your own on two layers -> saved and opened in a few seconds, and the window goes on working meanwhile.

**Q163 (D) "Open with" (D-098).** After the installed app has updated itself (it can ask, or need a day): a right click on a `.paint` file in Dolphin ->
Open with -> JuStPaint -> its layers. (Before that it is not on the list.)

**Q164 (D) A new, empty drawing, Ctrl+Shift+N, wait two seconds** -> no "Recover Document". (It came up in 3.0.0.)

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
22. (M) File > Save -> the file is in Downloads. Close and reopen -> the
    drawing is back.

### Language
23. (D) Extras > Language > Polish: menus, Attributes, Save As, one message
    -> Polish, no mixed texts; back to English.
