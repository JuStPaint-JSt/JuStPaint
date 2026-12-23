# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q98) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`, Q90-Q93: `git show 51d65d8:docs/QA.md`,
Q94-Q95: `git show ef6ffea:docs/QA.md`, Q96-Q98: `git show 299a2d9:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**Just UI** (until it becomes the default): DevTools > Console,
`localStorage["jspaint dev just"] = "true"`, reload, Extras > Themes > Just
Light.

## Open

**Q99 The Magnifier again (D-061 Am. 1).** Just. (1) From 100 %: right clicks to the
end, left clicks back up to 1000 %. (2) The zoom slider all the way to the left, and the
list of presets. -> (1) 75, 50, 40, 30, 20, 10; up by 10 to 50 %, then by 25. (2) 10 % is
the lowest.

**Q100 Text in the selected color (D-045 Am. 4).** Just next to the VM. (1) Color 1 red,
Color 2 blue; select Color 2, Text tool, type. (2) Select Color 1 and type on. (3) Mark
the text, select Color 2, then click green. (4) A right click on a color of the palette.
(5) Background fill on, with Color 1 and with Color 2 selected. (6) With Color 2
selected: a line with the Pencil, a shape, a Fill, all with the left button. -> (1) Blue,
the caret too. (2) Red at once, the caret too; the blue letters stay. (3) All blue, then
all green. (4) The text stays, the other color changes. (5) The background has the color
that is **not** selected (it stays while letters in the box have that color, or they would
vanish) - **please compare with the VM**. (6) Ours draws with Color 1, the
right button with Color 2 - **please compare with the VM**.

**Q101 Fill and Invert color (D-063).** Both interfaces. (1) A photo: Fill with Tolerance 0
and 20 % (Just), Shift + Fill, the right button; Undo and Redo after each. (2) A closed
shape in a big picture: Fill, Undo. (3) Invert color twice, with a selection too, and on
a PNG with transparency. (4) **On the old laptop:** Image properties 6000 x 4000, a few
strokes, then F12 > Console, paste the line below, and Fill the background 3 times
(Undo in between). -> (1-3) Looks as before, Undo exact. (4) The Console shows the time
of each Fill: please send the numbers. Over 1000 ms: we talk about a thread again.

```js
{ const fill = get_tool_by_id("TOOL_FILL"), run = fill.pointerdown; fill.pointerdown = function (...args) { const start = performance.now(); run.apply(this, args); console.log(Math.round(performance.now() - start), "ms"); }; }
```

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
