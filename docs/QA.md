# QA - what the owner checks by hand

Two lists: **Open** (new work waiting for the owner) and the **Release run**
(before every tag). The Playwright tests cover menus, dialogs, tools, keys,
themes, zoom, autosave, broken files and "no request leaves the origin";
here is only what a test cannot see: the installed app, real devices, other
programs, and whether it looks and feels right.

D = desktop (Brave Origin, KDE), M = phone (Brave, Android). Steps ->
expected. A new feature adds a scenario to Open; once passed, it goes away
or leaves one line in the release run. Numbers in the code and in
`decisions.md` (Q1-Q89) are earlier scenarios, passed, retired or part of
the release run (Q30 and Q35: steps 8, 10 and 12); their text:
`git show 2594c76:docs/QA.md`, Q75-Q79: `git show 15546ec:docs/QA.md`,
Q80-Q82: `git show 3d02729:docs/QA.md`, Q83-Q85: `git show 4bbfb77:docs/QA.md`,
Q86-Q89: `git show 9acaf54:docs/QA.md`.

**Before testing a build on the dev server:** Ctrl+Shift+R. A plain reload
keeps the version the Service Worker holds until every tab of it is closed
(D-007).

**Just UI** (until it becomes the default): DevTools > Console,
`localStorage["jspaint dev just"] = "true"`, reload, Extras > Themes > Just
Light.

## Open

**Q90 Lighter animations (D-058).** Just, Settings > Animations on. (1) Pull the
window from wide to narrow and back, slowly and quickly. (2) The same on the old
laptop, with menus, tools and dialogs too. There also open `brave://gpu`: the
first list, "Graphics Feature Status". -> (1) The shapes stay in their places and
fade; nothing flies, no scroll bar flashes under them. (2) No stutter. The lines
"Compositing" and "Rasterization" say "Hardware accelerated"; if not, tell me.

**Q91 Magnifier steps (D-056).** Just: click with the Magnifier from 100 % up to
1000 %, then back with the right button; the same in the VM. -> 10 points up to
200 %, then 25 (225, 250...), from 600 % 50; the same way back. Does the VM go
back in the same steps (225 -> 200 -> 190)?

**Q92 Tool options (D-059).** Just Light and Dark next to the VM: the order of
Tools, the tool or shape in use, the lists Selection, Brushes, Outline, Fill, Size,
their icons, the Brushes icon, File > Manage storage. -> The same as in Windows
11, or as close as free icons get.
Questions for the VM (Paint opened anew):
1. A shape, before touching Size: which size is marked, 1, 3, 5 or 8 px?
2. Set Size to 8 px, close Paint, open it, pick a shape: 8 px, or the first one?
   And the brush size, after the same?
3. Outline "No outline" **and** Fill "No fill": is it possible? What does
   dragging a rectangle do then?
4. Draw a rectangle and let go. Is there a frame with handles around it? Can you
   still move it, resize it, change its color, outline and size? What ends that:
   a click outside, Escape, another tool? How many Ctrl+Z take it away?
5. Pick a color with the Color picker, left and right button: which tool is on
   afterwards?

**Q93 Message sounds, next try (D-056).** Listen (KDE's own files, the license
fits), and tell me one for a message and one for an error. Now in use:
`dialog-information` and `dialog-error`.
`for s in completion-partial bell-window-system message-new-instant dialog-question outcome-success; echo $s; pw-play /usr/share/sounds/ocean/stereo/$s.oga; sleep 1; end`
and for errors:
`for s in dialog-warning-auth completion-fail outcome-failure dialog-error-serious; echo $s; pw-play /usr/share/sounds/ocean/stereo/$s.oga; sleep 1; end`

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
