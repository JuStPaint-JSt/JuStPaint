# QA - manual acceptance scenarios

Run by the owner before every release tag. D = desktop (Brave Origin,
CachyOS KDE), M = phone (Brave, Android). Each scenario: steps -> expected.
Keep this file current whenever behavior changes. Record results in PROGRESS.md ("Zaległe testy ręczne").

Before testing a new build on the dev server: reload with Ctrl+Shift+R.
It loads every file from the server, past both the Service Worker cache
(D-027) and Brave's HTTP cache (`python -m http.server` sends no
Cache-Control). A plain reload keeps running the version the Service Worker
holds until every tab of it is closed (D-007). DevTools > Network > "Disable
cache" does not bypass the Service Worker; DevTools > Application > Service
workers > "Bypass for network" does.

## Install and offline

**Q1 (D, M) Install.** Open the hosting origin, install the app (Brave
menu > Install app / Add to Home screen).
-> Opens in its own window (standalone), no address bar. Name "JuStPaint"
(launcher / app menu; phone home screen label "JSt"), icon = paint jar with
brushes and a page with a dotted "JS", centered, not "JS Paint".

**Q1a (D) Open with.** With the app installed: in Dolphin, right-click a
PNG (then a JPEG, a BMP) > Open With > the app. Then select two images and
open them the same way.
-> The first time, Brave asks whether the app may open the file: Allow. The
image opens in a new app window, title = file name; with two files, two
windows. Nothing else is replaced: an already open window keeps its picture.

**Q2 (D, M) Offline launch.** Close the app. Desktop: disconnect the network
(or stop the server). Phone: airplane mode. Launch the app.
-> Starts normally; every menu, dialog and theme works.

**Q3 (D) Update without interruption.** With the app open and a drawing in
progress, deploy a new version. Keep drawing, then close and reopen the app
(twice if needed).
-> Nothing changes while drawing. After relaunch: the news indicator next
to the menus is shown and opens Project News with the new version's entry
(D-007 Amendment). The drawing is still there (autosave).

**Q3a (D) Service Worker goes idle.** Launch the app, wait 1 minute without
touching it, open Brave's Task Manager (Shift+Esc).
-> No "Service Worker" row for the app's origin (it stopped when idle), or
open `brave://serviceworker-internals` -> the app's entry says "STOPPED".

## Daily quick edits

**Q4 (D) Paste a screenshot.** Take a screenshot with Spectacle, focus the
app, Ctrl+V.
-> Image pasted as a selection; canvas grows if the image is larger.

**Q5 (D) Crop.** Select a region of the pasted image and crop to it.
-> Canvas = selected region only.

**Q6 (D) Rotate / flip.** Image > Flip/Rotate: 90°, 180°, horizontal flip.
-> Image rotates/flips correctly; undo (Ctrl+Z) restores each step.

**Q7 (D) Save without the Brave flag.** File > Save as PNG.
-> Brave downloads the file. With Brave's "Ask where to save each file
before downloading" on: a native save dialog opens and can overwrite the
original after confirmation.

**Q8 (D) Open.** File > Open a PNG and a JPG; drag and drop a BMP onto the
window.
-> All three open correctly.

**Q9 (D) Text.** Text tool: type text, change font and size in the text
toolbar; View > Text Toolbar toggles it.
-> Fonts list opens, text renders; toolbar hides/shows.

## Kept extras

**Q10 (D) Autosave.** Draw something, close the app, reopen it (autosaves
live in IndexedDB since D-034; see also Q30).
-> The drawing is restored.

**Q11 (D) Manage Storage.** Open Manage Storage.
-> Lists autosaved images; deleting one removes it.

**Q12 (D) History.** Draw 5 strokes, undo 2, draw 1, open History
(Ctrl+Shift+Y).
-> The undone branch is visible and can be restored.

**Q13 (D, M) Themes.** Switch System, Classic Light, Classic Dark, Modern
Light, Modern Dark; relaunch.
-> All look right; the choice persists. First ever launch = System
(D-032, see Q29). No other themes exist.

**Q14 (D) Print.** File > Print.
-> Print preview shows the image only (no canvas border or UI).

**Q14a (D) Project News.** Fresh profile (or delete the localStorage key
`jspaint latest news seen`), open the app.
-> The status bar shows the "new" badge + "First version". Clicking it opens
Project News with our entry only; the badge disappears and stays gone after
a reload. Help > About Paint shows no "Checking for updates..." line;
"What's New?" opens the same news.

**Q14b (D) Exit, About, Help.** Installed app window, fresh launch: File >
Exit. Then in a normal browser tab: File > Exit; open the Help menu; Help >
About Paint; press F1; draw something and open Edit > History.
-> The app window closes (it may stay open if the window already has
history - then nothing happens). In a tab, Exit does nothing (never opens
another site). About: see Q20. No E-mail or Discord lines; Donate only as "coming soon" text. The Help menu has only "About Paint" (D-025); F1
does nothing; the status bar shows no "For Help..." text. History entries
show their small icons (no broken images).

**Q14c (D) No Imgur.** Open the File menu.
-> File has no "Upload To Imgur". (The "Rendered GIF" window it used to sit
in went away with R07, see Q14h.)

**Q14d (D) No Load From URL.** DevTools (F12) > Network open. (1) Open the
File menu. (2) In another Brave tab right-click any picture > "Copy image
address", come back and press Ctrl+V; then try Edit > Paste too. (3) Same
picture > "Copy image", Ctrl+V. (4) Select part of your drawing, Ctrl+C,
click elsewhere, Ctrl+V. (5) Type `#load:https://example.com/a.png` at the
end of the app address (replacing the `#local:...` part) and press Enter.
-> (1) No "Load From URL"; Save As is followed by a divider, then Manage
Storage. (2) "The information on the Clipboard can't be inserted into
Paint." and no request in Network. (3) and (4) paste as a selection. (5) No
request, nothing loads, the address turns back into `#local:...`.

**Q14e (D) No Multi-User or Discord; autosave intact.** DevTools (F12) >
Network open. (1) Open Extras. (2) Draw something, wait a second, reload
(F5). (3) Replace the `#local:...` part of the address with
`#session:test` and press Enter. (4) File > Manage Storage. (5) File > Exit
in a normal tab.
-> (1) No "Multi-User" submenu (Render History As GIF, a divider, then
Themes).
(2) The drawing comes back. (3) No Firebase or other request, no message,
the address turns into a new `#local:...`; the drawing stays (copied into
the new session, as upstream does for any new `#local:` id). (4) Both
documents are listed with thumbnails; "Open" opens one in a new tab. (5)
Nothing happens (no Discord message).

**Q14f (D) No Speech Recognition.** (1) Open Extras. (2) Draw a line with
the Line tool and press Esc while still holding the mouse button. (3) Add
`,speech-recognition-mode` to the end of the address and press Enter.
-> (1) No "Speech Recognition" item (Language, a divider, then Manage
Storage). (2) The line is cancelled. (3) No microphone prompt, no
message; the app works normally.

**Q14g (D) No Draw Randomly.** (1) Open Extras. (2) Draw a rectangle with
the Rectangle tool, then press Esc. (3) F12 > Console, type
`simulateRandomGesturesPeriodically` and press Enter.
-> (1) No "Draw Randomly" item and no double divider (History, one
divider, then Themes). (2) Nothing changes, no error. (3)
"ReferenceError: ... is not defined".

**Q14h (D) No Render History As GIF.** (1) Open Extras. (2) Draw a few
strokes, zoom to 400% with View > Zoom > Large Size (not
Ctrl+PageDown - in a browser that switches tabs), press Ctrl+G twice, then
Ctrl+Shift+G. (3) F12 > Console, type
`GIF` and press Enter.
-> (1) Extras starts with History, one divider, then Themes - no "Render
History As GIF". (2) Ctrl+G shows, then hides the pixel grid (thin lines between pixels,
only drawn at 400%+; same as View > Zoom > Show Grid); Ctrl+Shift+G does nothing (no
window, no grid change, no browser find bar). (3) "ReferenceError: GIF is
not defined".

**Q14i (D) No Head Tracker, Dwell Clicker, Enlarge UI, Quick Undo Button,
Vertical Color Box.** (1) Open Extras. (2) Add
`,enlarge-ui,dwell-clicker,head-tracker,vertical-color-box-mode,easy-undo`
to the end of the address and press Enter; then try
`#eye-gaze-mode` alone. (3) Check every theme (Classic Light/Dark, Modern
Light/Dark): menus, tool box, color box, Colors > Edit Colors, Image >
Attributes / Flip/Rotate / Stretch/Skew. (4) Polygon: click-drag a first
side, click two more points, double-click to close. Curve: drag a line,
then bend it twice. (5) Colors > Edit Colors > Define Custom Colors >>,
drag across the rainbow square and the brightness bar.
-> (1) Extras: History, Themes, Language, a divider, Manage Storage, a
divider, Project News - nothing in between. (2) Nothing changes: normal
size UI, color box stays at the bottom, no floating buttons, no webcam
prompt, no errors; the address shrinks to `#local:...` after a moment.
(3) Everything looks exactly as before. (4) Both draw as before (polygon
closes on double-click, first drag draws a line). (5) The color follows
the pointer, also when you drag outside the square/bar.

**Q14j (D) Languages: English and Polish only.** (1) Open Extras >
Language. (2) Pick "Język Polski", confirm the reload. Open File > Save As
and look at the file type list; open Image > Attributes. (3) Drag the
color box off the bottom edge into the canvas, then back; do the same with
the tool box (left edge). (4) Switch back to English the same way.
(5) F12 > Console, type `localStorage["jspaint language"] = "he"`, Enter,
then reload (F5) with the Network tab open. Finish with
`delete localStorage["jspaint language"]` and reload.
-> (1) Exactly two items: English and Język Polski, each with its flag.
(2) After the reload the app is in Polish (Plik, Edycja, Widok...); file
types and Attributes are Polish too. (3) Both dock back where they were,
same as before. (4) English again. (5) The app opens in English, tool box
on the left, normal left-to-right layout; no request to `localization/he`
or any `.rtl.css` file; no errors.

**Q14k (D) Four themes, no seasonal theme.** (1) Open the app in a Brave
private window (empty storage). (2) Open Extras > Themes. (3) Pick each
theme in turn; in each, look at the menus, tool box, color box, Colors >
Edit Colors and Image > Attributes. (4) F12 > Console, type
`localStorage["jspaint theme"] = "winter.css"`, Enter, reload (F5) with the
Network tab open.
-> (1) System (Modern Dark if the system is dark, Modern Light if light),
no grinch button in the bottom-right corner (also in December). (2) System
plus exactly four: Classic Light, Classic Dark, Modern Light, Modern Dark.
(3) Each looks exactly as before. (4) System loads (as in 1); no
request to `winter.css`, `fonts.googleapis.com` or any other host; no
errors.

**Q14l (D) No PDF import.** (1) File > Open, pick any PDF. (2) Drag a PDF
from Dolphin onto the canvas. (3) Edit > Paste From..., pick a PDF (if the
picker lets you choose it).
-> Each time: a "Paint cannot open this file." message (same as for any
unsupported file); the drawing stays unchanged; no errors in the console.

**Q14m (D) Icons and cursors after the asset sweep.** (1) Look at the
browser tab. (2) Pick each tool and hover the canvas; drag a selection
handle. (3) Image > Stretch/Skew. (4) File > Open, pick a `.txt` file.
(5) On a fresh image press Ctrl+Y. (6) Extras > Themes.
-> (1) The paint icon is in the tab. (2) Every tool shows its cursor; the
handle shows a resize arrow. (3) Four small icons next to the inputs.
(4) "Paint cannot open this file." with the yellow warning icon. (5) A History
hint with the blue info icon. (6) System + four themes, no "New!" or "Updated!" GIFs.
DevTools Console: no "Failed to load resource" errors.

**Q14o (D) Polish: JS Paint strings and access keys.** Extras > Language >
Język Polski. (1) Look at the menu bar. (2) Press Alt+F, then Esc twice;
Alt+X, then T. (3) Hover each item of Extras and Extras > Themes, read the
status bar. (4) Image > Attributes. (5) File > Save As, open the type list.
(6) Switch back to English.
-> (1) "Plik (F) Edycja Widok (V) Obraz (I) Kolory (C) Pomoc (H)
Dodatki (X)", one letter underlined in each. (2) Plik opens; Dodatki opens,
then Motywy with "Klasyczny jasny", "Klasyczny ciemny (D)", "Nowoczesny
jasny (M)", "Nowoczesny ciemny". (3) Polish descriptions, no English text.
(4) "Rozdzielczość:", "Przezroczysty", "Nieprzezroczysty"; underlined
letters, Alt+letter moves focus. (5) "Pliki ikon" and "Mapa bitowa 32 bitowa
z przezroczystością". (6) English menus as before (Alt+X opens Extras).
Console: no errors. Known upstream bug, not a failure (D-026): View Bitmap
chosen with the keyboard (Alt+W, M / Alt+V, V) closes at once with
"Element is not connected"; Ctrl+F and the mouse work.

**Q14n (D) No reference overlay, wheel still works.** (1) Open
`http://127.0.0.1:8700/#compare-reference-tool-windows`, wait 2 s.
(2) Draw something larger than the window, then scroll the mouse wheel over
the canvas. (3) Hold Alt and scroll the wheel over the canvas.
-> (1) The address ends with `#local:...`; no faded Win98 screenshot over
the app, the toolbox stays docked, no menu opens by itself. (2) The canvas
scrolls as before. (3) Zoom in/out around the pointer, as before. Console:
no errors.

**Q14p (D) F1 and paste after the phase 2 review.** Normal browser tab.
(1) Press F1. (2) Take a screenshot (Spectacle, copy to clipboard), then
Ctrl+V in the app. (3) Copy a web address as text (e.g. from the address
bar), then Ctrl+V in the app.
-> (1) Nothing happens: no new tab with the browser's help page, no window.
(2) The screenshot is pasted as a selection. (3) "The information on the
Clipboard can't be inserted into Paint." and nothing is downloaded.

## Branding (Phase 4)

**Q20 (D) About.** Help > About Paint.
-> Icon, "JuStPaint", "Version 1.7.0", then: "JSt - JS Paint without
the Pain. Just Paint!" ("JSt" in bold, "JS Paint" a link); "Made by WiN -
GPL-3.0"; "Donate - coming soon" (plain text, no link) - Feedback -
GitHub Page - Privacy Policy; one empty line; "HUGE and special thanks
to Isaiah Odhner", and on the next line "for his amazing work on JS Paint!
- MIT License - Libraries" (D-038). The window is about as wide as
upstream's About (no single very long line).
"JS Paint", "WiN", "Feedback", "GitHub Page" and "Isaiah Odhner" open
github.com/1j01/jspaint, github.com/WszystkoiNic, the JuStPaint issues,
the JuStPaint repository and isaiahodhner.io in a new browser tab;
"GPL-3.0", "Privacy Policy", "MIT License" and "Libraries" open the local
texts (also offline); in "Libraries" the copyright lines of FileSaver.js
("Copyright (c) 2016 Eli Grey" with a real copyright sign) and bmp-js
(three Chinese characters) are not garbled. "What's New?" opens Project
News.

**Q21 (D) Icon in the system.** With the app installed (one installed
before Phase 4: launch it; Brave may ask to accept the new name and icon -
accept, or uninstall and install again): look at the KDE app menu,
the task bar while it runs, a desktop shortcut (if any) and the Brave tab
favicon.
-> The new icon everywhere, centered, not cut off, not blurry at panel
size; no old "JS Paint" icon left.

**Q22 (D) Name in texts.** Extras > Themes: hover each theme; Extras >
Project News: hover. Switch to Polish (Extras > Language) and repeat.
-> Status bar says "JuStPaint" ("Makes JuStPaint look like...",
"Nadaje programowi JuStPaint..."), never "JS Paint". The window title stays
"untitled - Paint" (MS Paint fidelity, D-017).

**Q23 (D) GitHub Pages notice.** Only possible on a `*.github.io` copy
(publishing); covered by an automated test until then. Open the app there
for the first time.
-> An info box "Privacy" says GitHub (Microsoft) sees the IP address of
every online launch; OK closes it; reload -> it does not come back. On any
other host it never appears.

## Removed features and privacy

**Q15 (D) Nothing removed is visible.** Open every menu and submenu.
-> No Multi-User, Imgur, Load From URL, Speech, Head Tracker, Dwell Clicker,
Enlarge UI, Quick Undo, Vertical Color Box, Draw Randomly, Render History As
GIF, Help Topics, Discord, GitHub, Donate, Winter, Occult or Bubblegum
entries. Extras > Language offers only English
and Polish; Extras > Project News opens our own news (D-024). No menu item
does nothing when clicked.

**Q16 (D) Zero foreign requests.** DevTools (F12) > Network, "Preserve
log" on, reload, use several tools, open every dialog.
-> Every request goes to the app's own origin. Nothing else.

**Q24 (D) Broken image files (D-030).** Make two broken files (fish):
`head -c 3000 /usr/share/icons/hicolor/256x256/apps/brave-origin.png > /tmp/broken.png`
(any PNG over 3 KB works) and `printf 'BM%s' 0123456789 > /tmp/broken.bmp`.
Drag each onto the canvas; then File > Open each; then Edit > Paste From.
-> Every time, within a second, "Paint cannot open this file." (never
"Internal application error"), OK closes it, the picture is unchanged and
the app keeps working (draw a line). The tab never freezes.

**Q17 (D) RAM.** Brave Task Manager (Shift+Esc) after load and after a few
minutes of drawing.
-> Memory of the app's process; write the numbers into PROGRESS.md next to
the baseline.

## Phone

**Q18 (M) Touch.** Draw with one finger; pan with two fingers; pinch to zoom.
-> Drawing doesn't trigger on two-finger gestures; zoom and pan work.

**Q19 (M) Save on the phone.** Draw, File > Save.
-> The file appears in the phone's Downloads.

## v1.5 improvements (D-032)

**Q25 (D) View Bitmap from the keyboard.** Press Alt+V, then V. Then press
any key. Repeat with Ctrl+F, then Ctrl+F again (hold Ctrl, press F twice).
-> The picture shows full screen and stays there until the key; the key
closes it, the app is back as before. No "Internal application error"
window. Ctrl+F+F opens and closes it without reopening.

**Q26 (D) Attributes: size under 1 px.** Image > Attributes. (1) Width 0,
OK. (2) Width 300, Height empty, OK. (3) Units Inches, Width 0.001, OK.
(4) Units Pixels, Width 300, Height 200, OK. Repeat (1) in Polish.
-> (1)-(3) A message "Please enter a positive integer." (Polish: "Wprowadź
liczbę dodatnią."); after its OK the Attributes window is still open, the
wrong field selected, the picture unchanged. (4) The picture becomes
300 x 200.

**Q27 (D) Ctrl+wheel and touchpad pinch zoom.** Open a big picture (e.g.
a screenshot), Ctrl+Shift+R first. (1) Point at a detail, Ctrl+wheel up
a few notches, then down. (2) Same with a touchpad pinch out / in.
(3) Alt+wheel still zooms. (4) Ctrl+wheel over the menu bar and over a
dialog (Image > Attributes).
-> (1) The picture zooms in and out; once it is bigger than the window,
the detail stays under the cursor. While the whole picture fits, it grows
from the top-left corner (upstream, same as Alt+wheel). (2) Smooth zoom,
same anchor. (1)-(4) The menus, tool box and dialogs never change size
(no browser page zoom; Brave shows no zoom icon in the address bar).

**Q28 (D) Real Win98 shortcuts in the app window.** (1) In a normal Brave
tab: open File, View > Zoom and Image, read the shortcuts. (2) In the
installed app (its own window): the same menus, then press Ctrl+N (answer
"No"/Cancel if asked to save), Ctrl+T twice, Ctrl+PgDn, Ctrl+PgUp, Ctrl+R
(Cancel), Ctrl+W (Cancel), Ctrl+Shift+N, Ctrl+Z.
-> (1) Tab: New "Ctrl+Alt+N", Flip/Rotate "Ctrl+Alt+R", Stretch/Skew
"Ctrl+Alt+W"; Exit, Tool Box, Normal/Large Size and Clear Image show no
shortcut. (2) App window: New "Ctrl+N", Exit "Alt+F4", Tool Box "Ctrl+T",
Normal Size "Ctrl+PgUp", Large Size "Ctrl+PgDn", Flip/Rotate "Ctrl+R",
Stretch/Skew "Ctrl+W", Clear Image "Ctrl+Shift+N". Each key does its menu
item; the window never closes, reloads or opens a new window.
(3) App window, Text tool: drag a text box, type "abc", press Ctrl+W,
Ctrl+R, Ctrl+N, Ctrl+T. -> Nothing happens; the window stays, "abc" stays.
(4) App window: Brave's app menu (three dots in the title bar) > "Open in
Brave", then open File and Image. -> The page moves to a tab without
reloading and shows the tab shortcuts from (1). (5) In that tab use the
address bar's "Open in JuStPaint" icon. -> Back in the app window with the
shortcuts from (2).

**Q29 (D, M) Theme "System".** (1) Brave private window (empty storage):
open the app. (2) KDE System Settings > Colors & Themes: switch between
Breeze Light and Breeze Dark with the app open (phone: Android dark
theme on/off). (3) Extras > Themes > Classic Light, switch the system
again. (4) Extras > Themes > System, reload. Polish: the item is
"Systemowy".
-> (1) Extras > Themes shows System greyed out (current); the look
matches the system: Modern Dark when dark, Modern Light when light.
(2) The app switches at once, no reload. (3) Stays Classic Light.
(4) Follows the system again, also after the reload. If Brave itself is
set to a fixed light/dark appearance, it follows Brave instead.
(5) System theme: Colors > Edit Colors, change the first color, OK; then
switch the system light/dark. -> The theme follows, the edited color stays.
(Picking a theme by hand in Extras > Themes resets the palette, as
upstream does.)

## Optimization pass (D-033, D-034, D-035)

**Q30 (D) Big PNG and its autosave.** Use a big photo-like PNG (e.g.
3840x2160, several MB; Ctrl+Shift+R first). (1) Open it with "Open with"
(installed app) and, in another window, with File > Open. (2) Draw a line
on it, wait 2 s, reload (F5). (3) File > Manage Storage. (4) In the other
window (File > Open, not reloaded yet): draw a line, Ctrl+Z, wait 2 s, F5.
-> (1) The image shows at once (well under a second, no freeze after it);
no "Storage Error". Colors match other viewers (no gamma or color-profile
shift). (2) The image with the line comes back. (3) It is the first row,
the list starts at the top and the first Remove button has the focus;
Remove deletes it. (4) The image comes back without the line, colors
unchanged.

**Q31** retired: old autosaves are not migrated (D-034 Amendment).

**Q32 (D) Fingerprinting Protection notice.** Brave with fingerprinting
blocking on (the default) for the app's address. (1) Open the app, Ctrl+Shift+R.
(2) OK, then reload. (3) "Don't show again", then reload. (4) Polish
(Extras > Language): F12 > Console,
`localStorage.removeItem("canvas noise notice off")`, reload. (5) Follow
the notice: lion icon > turn off fingerprinting blocking for this site,
remove the key as in (4), reload.
-> (1) A "Fingerprinting Protection" box explains the noise and the Brave
setting; ASCII hyphens only. (2) It shows again. (3) It no longer shows.
(4) The same box in Polish ("Ochrona przed fingerprintingiem"). (5) No box:
the browser no longer changes the pixels. The console check from the
owner's report (gray square) now gives 0.

**Q33 (D) Rarely used parts load on first use (D-033).** Dev server on
8700 running; open the app, wait 5 s (precache), F12 > Network with
"Preserve log". (1) Reload (F5): no request for `UTIF.js`, `bmp.js`,
`anypalette-0.6.0.js`, `FileSaver.js`, `font-detective.js`. (2) Stop the
dev server, reload. (3) Colors > Save Colors, save as `test.pal`; Colors >
Get Colors, pick it. (4) File > Save As "24-bit Bitmap" and "TIFF"; File >
Open both. (5) Text tool: open the font list in the text toolbar.
-> (1) None of the five files is loaded at start. (2) The app starts
(Service Worker). (3)-(5) Everything works offline as before; each library
shows up in Network ("(ServiceWorker)") only at its first use; no error in
the console.

**Q34 (D) Window close button glyph.** Theme Modern Dark (or Modern).
(1) Text tool: drag a text box, look at the top-right corner of the
"Fonts" window. (2) The same on the Tools and Colors windows (drag one out
of its dock) and on any dialog (e.g. Image > Attributes). (3) Theme
Classic: File > Open any non-image file (e.g. a `.txt`), look at the
arrows of the "Bitmap Image" / "Palette" sections, open one.
-> (1)-(2) A plain "x" (multiplication sign), never "A with tilde and a
dash". (3) A right triangle, a down triangle when open; never garbled text.

**Q35 (D) Recompressed sound and images (D-033 item 6).** Sound on.
(1) File > Open a non-image file (e.g. a `.txt`) and pick "Bitmap Image" -
the error message box opens. (2) Compare with the old Lite side by
side: the icon of that message box and of File > New on an edited image
(warning), the tool icons in all four themes, the Airbrush and Fill
cursors over the canvas, the Text toolbar, the app icon in the title bar /
taskbar.
-> (1) The usual Windows 98 chord, same length and tone as before.
(2) Everything looks exactly the same (colors, edges, transparency).

**Q36 (D) Backup of a file that changed on disk (1.6.0 code review).**
Dev server on 8700. In a terminal (fish):
`cp /usr/share/wallpapers/cachyos-wallpapers/DarkStreaks.png ~/q36.png`.
(1) File > Open `~/q36.png`; do not draw. Wait 2 s. (2) In the terminal:
`cp /usr/share/wallpapers/cachyos-wallpapers/limine-splash.png ~/q36.png`
(the opened file changes on disk). (3) File > New. (4) File > Manage
Storage. (5) Repeat (1)-(2), then File > Open any other image instead of
File > New, and open Manage Storage again. Afterwards: `rm ~/q36.png`.
-> (4) and (5): the backup of the earlier session shows the DarkStreaks
picture (dark streaks), never a blank white page and never the picture
opened after it. No error message.

## v2.0 "Just" UI (D-036)

The Just UI is unfinished until stage F; only a dev flag offers it. To turn
it on: dev server on 8700, DevTools Console:
`localStorage["jspaint dev just"] = "true"`, then reload. To turn it off:
`delete localStorage["jspaint dev just"]`, reload (a saved Just theme then
falls back to System).

**Q37 (D) Stage B: the Win98 UI is unchanged.** Flag off. Use the app as
usual for a minute in Classic Light and Modern Dark: tools, colors, menus
with the mouse and with Alt+letters, View > Tool Box / Color Box / Status
Bar, drag the Tool Box out of its dock and back, Edit Colors, File > Open a
palette file (Colors > Get Colors).
-> Everything works and looks exactly as in 1.6.0. The status bar shows
the pointer position and the selection size as before.

**Q38 (D) Stage B: switching UI families.** Flag on, reload. (1) View >
Color Box (hide it). (2) Extras > Themes > Just Light. (3) Draw on the
canvas with the pencil, press Alt+F. (4) In the Console:
`import("/src/theme.js").then((m) => m.set_theme("modern.css"))`.
-> (2) The menu bar, Tool Box and Color Box disappear at once (no reload);
the canvas stays; a plain bottom bar shows the pointer position.
(3) Drawing works; Alt+F opens nothing (since stage C: the Just File
menu, see Q39). (4) The Win98 UI is back, the
Color Box still hidden (View > Color Box brings it back), the drawing is
still there, Alt+F opens the File menu.

**Q39 (D) Stage C: the Just chrome.** Flag on, Extras > Themes > Just Light,
window maximized. Compare with Windows 11 Paint (`docs/JUST-INVENTORY.md`).
(1) Look: menu row (File, Edit, View, Save, Undo, Redo, gear), toolbar
groups Selection, Image, Tools, Brushes, Shapes, Colors, Layers, two
sliders left of the canvas, the white canvas centered, status bar at the
bottom. (2) Click each tool in Tools; open Brushes (the small arrow) and
pick Calligraphy pen, Airbrush; draw with each. (3) With the pencil, brush
and eraser drag the Size slider (a bubble shows "Npx"); draw. Pick Fill:
the sliders hide. (4) Click Rectangle in Shapes, open Fill > Solid fill,
Size > 8px, click Red, then the lower big circle (Color 2), then Blue;
draw a rectangle. (5) Undo / Redo buttons; File > Save as > PNG picture;
Image > Rotate > Rotate right 90°, Flip > Flip horizontal, Resize and skew.
(6) Status bar: the zoom arrow > 200%, type 50 in the zoom field + Enter,
the +/- buttons, Fit to window. (7) Hover and click the dummies: Layers,
a shape after Polygon (e.g. Triangle), Brushes > Oil brush, the Opacity
slider, Edit > Copy visible layers. (8) Alt+F, Alt+E, Alt+V; Esc.
(9) Gear: Settings page; App theme Dark, then Use system setting; then
Classic interface > Classic Light. (10) Back in Win98: Extras > Themes >
Just Dark. (11) Make the window narrow (about 1100, 1000, 900, 750 px).
-> (1) Looks like the reference screenshots (Segoe-like system font,
Fluent icons, rounded hover backgrounds). (2)-(4) Each button selects its
tool (pressed look); drawings use the chosen brush, size, fill, thickness
and colors. (5) All act on the picture; Save as opens the save dialog with
PNG preselected. (6) The zoom follows; the canvas stays centered when it
is smaller than the window. (7) Each shows a "... - Coming soon!" tooltip
and does nothing else. (8) The Just menus open (Import to canvas, Save as
>, Print >, Image properties...). (9) The theme switches at once; Classic
Light brings back the Win98 UI with the drawing kept. (10) Just Dark: same
layout, dark colors. (11) Shapes, then Image, Tools and Colors fold into
single buttons; each opens its controls in a popup. Not yet (stage D/E):
Crop, Invert selection and Edit colors are disabled; Windows 11 shortcuts,
zoom slider, rulers; Win98-style dialogs.

**Q40 (D) Stage D1: Just zoom (D-037).** Flag on, Just Light, window
maximized, as a browser tab and then in the installed app window. (1) Hold
Ctrl and scroll up far, then down far, with the mouse over a corner of the
picture. (2) Ctrl+0, Ctrl+1, Ctrl+0 again. (3) In the app window only:
Ctrl+PageUp twice, Ctrl+PageDown three times. (4) Drag the zoom slider in
the status bar (between - and +) from end to end. (5) Fit to window button
(new icon). (6) File > Open a small picture (e.g. 100x100), then a big one
(e.g. a 4000x3000 photo); reload with the big one open. (7) Switch to
Classic Light, Ctrl+scroll: the Win98 zoom still goes to 8000 %; back to
Just Light. -> (1) The zoom stops at 1000 % and at 10 %; while the picture
is bigger than the window the point under the cursor stays put; a smaller
picture stays centered. (2) 100 %, then the whole picture fits the window,
then 100 %; in a tab Ctrl+0 / Ctrl+1 do not reset the browser zoom or
switch tabs. (3) 150 %, 200 %, then 150 %, 100 %, 75 %; in a tab these keys
switch browser tabs (expected, D-032). (4) The zoom field follows (10 % at
the left end, 1000 % at the right) and the canvas stays centered while it
fits. (5) The picture fits the window. (6) The small one opens at 100 %,
the big one fitted to the window, also after the reload. (7) Win98 zoom
unchanged; Just shows at most 1000 % again. Not yet: smooth (animated)
zoom - D2; sharp preview below 100 % - D3.

**Q41 (D) Stage D2: smooth zoom, Animations (D-037).** Flag on, Just
Light, window maximized, a picture bigger than the window at 100 % (e.g. a
photo, then Ctrl+0). (1) Zoom in / zoom out buttons, Ctrl+0, Ctrl+1, a
preset from the zoom list. (2) Ctrl+scroll one notch at a time, then three
or four notches fast, with the mouse over a detail of the picture. (3) Drag
the zoom slider. (4) Touchpad pinch, if there is one. (5) Settings (gear):
the "Animations" card under App theme; switch it Off, Back, repeat
(1) and (2); switch it On again; reload: the choice is kept. (6) In
Settings click a theme radio button, Back, then Ctrl+0 at once. (7) If
easy: Windows/KDE "reduce animations" setting with no choice made yet
(DevTools > Application > Local Storage: delete `jspaint just
animations`). -> (1) Every change slides smoothly in about 0.2 s, slowing down
at the end; no jumps. (2) The detail under the cursor stays put; fast
notches make one continuous movement (no stop between notches) and end at
the same zoom as slow ones. (3) and (4) follow the hand directly, without
lag. (5) The card shows On/Off next to the switch; Off: zoom changes at
once. (6) Ctrl+0 works (keys are not lost after Settings). (7) The switch
shows Off and zoom changes at once. Not yet: sharp preview below 100 % -
D3.

**Q42 (D) Stage D3: no lost pixels below 100 % (D-037).** Flag on, Just
Light. Draw with the pencil (1 px) a grid of thin lines, horizontal and
vertical, a few pixels apart, plus a short diagonal; or open a screenshot
with small text. (1) Zoom out step by step with Ctrl+PageDown or the zoom
out button: 75 %, 50 %, 25 %, 12.5 %, 10 %. (2) At 25 % draw a stroke with
the pencil and a brush, use Fill, then Ctrl+Z and Ctrl+Y. (3) At 25 %
select a part with Select and drag it, then click outside. (4) At 25 %
scroll a picture bigger than the window (e.g. a photo 4000x3000) both
ways. (5) Ctrl+0 back to 100 % and then 200 %. (6) Settings > Classic
interface, zoom out to 50 %, back to Just. (7) Optional: File > Print
preview at 25 %. -> (1) Every line stays visible at every zoom: below 100 %
they turn lighter or gray, but no line vanishes or flickers in and out
while zooming (before D3 lines dropped out below 100 %). 75 % looks soft,
not blocky. (2) Strokes, fill, undo and redo show at once, as at 100 %.
(3) The selection drags normally and lands where it was dropped. (4) No
empty strips or stale bits while scrolling (one frame of edge is fine).
(5) 100 % and above: sharp square pixels, as before. (6) The Win98 family
looks as before. (7) The print shows the picture, not a blank page.

**Q43 (D) After Q42: strokes smoothed while drawn, theme change, printing
(D-037).** Flag on, Just Light, a big picture (e.g. a photo 3000x2000)
with some thin lines drawn on it. (1) Zoom to 39 % (or Fit). Draw with the
pencil, then a brush (size 20), the airbrush and the eraser; drag a
rectangle and a line; draw a curve and a polygon. Watch the line while
drawing and when releasing the mouse. (2) The same at 75 %. (3) Hover over
the picture with the brush and the eraser. (4) Zoom from 25 % to 50 %,
100 % and 150 % (wheel and keys, Animations on). (5) Extras > Themes:
from Classic to Just Light and back, a few times (or Settings > Classic
interface). (6) At 25 %: File > Print (preview). (7) Draw for a while at
100 % on the big picture, in both families. -> (1) The stroke and shapes
look soft and whole while drawn, like the finished picture; nothing
changes when the mouse is released (at most a barely visible shade on the
edge of the line). No dotted or broken lines, no boxes or seams around the
stroke. (2) Same at 75 %. (3) The brush and eraser footprints follow the
pointer smoothly, leaving no trail. (4) No checkered box stays in the top
left corner at any zoom (Q42 bug). (5) The new interface appears at once,
styled: no giant icons or half-styled frame in between (Q42 bug). (6) The
preview shows only the picture: no sliders, status bar or zoom field
(Q42 bug). (7) Drawing feels as smooth as before or smoother.

**Q44 (D) Stage D4: Size slider 1-248 px (D-037).** Flag on, Just Light.
(1) Choose the Brush and drag the Size slider slowly from the bottom to the
top and back. (2) Click the slider and press the arrow keys, Page Up, Page
Down, Home, End. (3) The same with the pencil, a calligraphy brush, the
airbrush and the eraser (pick a yellow background color first). (4) Drag
the slider at 25 % and at 800 %. (5) Paint fast with a 248 px brush, the
airbrush and the eraser across a big picture (e.g. 3000x2000) at 100 % and
at Fit; then Ctrl+Z. (6) Just Dark, a white picture, the eraser: drag the
slider. (7) Pencil at 200 px, click the picture area outside the picture
(focus off the slider), press + and -. -> (1) The size goes from 1 to 248 px, the tooltip shows it; the
lower half of the slider holds the small sizes (80 px a little above the
middle). While dragging, the tool's footprint in the current color shows
in the middle of the view, as big as it will paint; it goes away when
the mouse is released. (2) Arrows change the size by 1 px, Page keys by
10 px, Home gives 1 px, End 248 px; the footprint shows for a moment.
(3) Pencil and brushes: the brush's shape (calligraphy: a slanted line);
airbrush: a circle; eraser: a yellow square. (4) The footprint follows
the zoom and never covers the toolbar or the sliders. (5) The stroke
follows the mouse without lag; the edges look as before; undo works.
(6) The white square is visible (a thin dark edge). (7) + gives 201 px
(upstream's "+" goes on to 500 px), - gives 200 px.


**Q45 (D) Printing only the picture (D-037, after Q43).** Both families.
(1) Just Light, a wide picture (e.g. 2500x1400) at 25 %: File > Print.
(2) A tall picture (e.g. 1000x3000). (3) Classic theme, a small picture
(e.g. 300x200). In the print dialog open More settings. -> (1) The
preview shows only the picture, from the top left with a margin of about
2 cm: no date, title, address or page number, and More settings has no
"Headers and footers" option. (2) The whole picture fits on one page,
nothing cut off at the bottom. (3) The same, the picture at its own size.

**Q46 (D) No freeze after strokes on big pictures (D-035 amendment).**
Both families. A picture of 3000x2000 (Image > Attributes, or open a
photo). (1) Brush 248 px (Just) or the biggest brush (Classic): many
fast strokes one after another, at 100 % and at Fit. (2) Ctrl+Z through
all of them, Ctrl+Y back, then Edit > History: jump to an older state.
(3) Draw, wait 2 s, reload. (4) Draw and close the app window at once,
open it again. -> (1) No pause between strokes (before: ~0.2 s after
each); one short pause only when you stop drawing for a second (the
autosave). (2) Every state comes back exactly, no faint noise. (3) and
(4) The last stroke is there after reopening.

**Q47 (D) Stage D5: Windows 11 keys (D-037).** Flag on, Just Light, in a
browser tab and in the installed app window. (1) Hover over Pencil, Fill,
Text, Eraser. (2) Click the picture area, press B, E, T, P. (3) Brush:
Ctrl and + (or =) a few times, then Ctrl and -; then a Rectangle: Ctrl
and + four times, Ctrl and - once. (4) The Fill tool: Ctrl and +; Ctrl+A, then Ctrl and -. (5)
F11, then F11 again; F11, then a click. (6) F12. (7) Ctrl+I and Ctrl+R
on a drawing. (8) Open File and View > Zoom; then move the page between
the tab and the app window (Brave menu: Open in JuStPaint / Open in
Brave) and open them again. (9) Classic theme: F11, Ctrl and +. -> (1)
Tooltips "Pencil (P)", "Fill (B)", "Text (T)", "Eraser (E)". (2) The
tool changes with each letter. (3) The brush grows and shrinks by 1 px,
the Size tooltip and the size on the canvas show for a moment; the
rectangle thickness goes 3, 5, 8, 9, then 8 (the Size dropdown agrees;
past 8 px see Q52).
(4) Fill: nothing changes, and the page itself never zooms; the
selection shrinks to half, as in Classic. (5) Only the
picture, on the whole screen; F11 or the click brings the app back. (6)
The Save As window. (7) Nothing happens (no inverted colors, no Flip and
Rotate, no reload). (8) Tab: New "Ctrl+Alt+N", Zoom in/out without keys;
app window: New "Ctrl+N", Zoom in "Ctrl+PageUp", Zoom out
"Ctrl+PageDown"; Full screen "F11" in both. (9) As before: F11 makes
the browser full screen; Ctrl and + changes the tool size as upstream.

**Q48 (D) Full screen at once on big pictures (Q47 note).** Both
families. Open a big photo (e.g. 3072x2048). (1) Just: F11. (2) Classic:
View > View Bitmap. -> (1) and (2) The picture fills the screen at once
(before: up to ~5 s of an empty screen); same picture and place as
before; any key or click brings the app back.

**Q49 (D) Big pictures: no freeze around a stroke (Q46).** Flag on, Just
Light. Open a big photo (e.g. 3000x2000), zoom to fit. (1) Draw 10 quick
brush strokes in a row. (2) Draw one stroke, wait about 1 s, then start
the next one at once (the autosave runs 1 s after a change). (3) The same
with the Eraser and the Airbrush. (4) Reload. -> (1)-(3) Every stroke
follows the pointer from its first move; no stroke freezes or jumps at
its start or its end. (4) The picture comes back with every stroke.

**Q50 (D) A stroke shows its result while drawing (D-037 c).** Both
families, at 100 % and at a zoom below 100 %. Ctrl+E (Image > Attributes
in Classic): Transparent; draw a thick black line with the brush; then
drag the Eraser across it and hold the button before releasing. -> While
held, the erased part shows the same checkerboard as after the release;
no rainbow colors anywhere; nothing changes at the release.

**Q51 (D) All 8 canvas handles in Just (D-037 f).** Flag on, Just Light,
a small picture (e.g. 400x300) with a drawing near the top-left. (1) Drag
the left handle 50 px to the left. (2) Drag the top handle 50 px down.
(3) Drag the top-left corner handle outwards. (4) Ctrl+Z three times.
(5) Classic theme: the left, top and top-left handles. -> (1) A strip of
color 2 appears on the left, the drawing moves right with the picture
(a picture that fits stays centered; a bigger one keeps its right edge
in place); the status bar shows the new size while dragging.
(2) The top 50 px are cut off. (3) Both sides
grow. (4) Each Ctrl+Z undoes one drag. (5) As before: those handles do
nothing (the cursor does not change over them).

**Q52 (D) Shape thickness past 8 px (D-037 g, amended after Q52).** Flag
on, Just Light, Rectangle tool, thickness 3. (1) Ctrl and + six times,
drawing a rectangle after each. (2) Open the Size dropdown. (3) Hold Ctrl
and + until it stops; then + alone. (4) Ctrl and - until 8 px, then once
more; open the Size dropdown. -> (1) 5, 8, 9, 10, 11, 12 px; the Size
slider on the left follows. (2) 1, 3, 5, 8 px, none checked. (3) It stops
at 248 px; + alone goes on (up to 500 px, as upstream). (4) 8, then 5
px; 5 px checked.

**Q53 (D) Crop (D-037 D6).** Flag on, Just Light, a drawing. (1) With
no selection, look at the Crop button (Image group). (2) Select a
rectangle, click Crop. (3) Ctrl+Z; select again, Ctrl+Shift+X. (4)
Ctrl+Z; Free-form select a triangle, Crop. -> (1) Disabled. (2) and (3)
The picture is just the selected part; the size in the status bar
agrees; Ctrl+Z brings the whole picture back in one step. (4) The picture
is the triangle's box; outside the triangle: white, also when color 2 is
another color (as Windows 11 Paint).

**Q54 (D) Invert selection (D-037 D6).** Flag on, Just Light, a drawing.
(1) Select a rectangle in the middle; Selection dropdown > Invert
selection. (2) Delete. (3) Ctrl+Z. (4) Without a selection, open
the Selection dropdown. -> (1) The dashed frame goes around the whole
picture. (2) Everything except the rectangle turns color 2. (3) The
deleted part comes back. (4) Invert selection is
disabled.

**Q55 (D) Canvas context menu, Ctrl+Shift+I (D-037 D6).** Flag on, Just
Light, a drawing. (1) Pencil: drag with the right button. (2) Rectangle
select: right-click the picture. (3) Escape; select a part, right-click
inside it; open Rotate and Flip; choose Rotate right 90°. (4) Right-click
near the bottom of the screen; choose Resize. (5) Shift+F10; arrows,
Enter; then the Menu key; Escape, then press P. (6) Ctrl+Shift+I; then
Ctrl+I. (7) Classic theme: right-click with the select tool. -> (1) It
draws with color 2, no menu. (2) A Windows 11 menu at the pointer: Cut,
Copy, Paste | Copy visible layers, Crop, Select all, Invert selection,
Delete | Rotate >, Flip >, Resize, Invert color; Cut, Copy, Crop, Invert
selection, Delete disabled; no browser menu. (3) The selection stays
while the menu is open; the submenus open; the selection rotates. (4) The
menu opens upwards; Resize opens Stretch and Skew. (5) The menu opens at
the selection (or the middle of the picture) with Cut highlighted;
arrows and Enter work; Escape closes it and P picks the Pencil at once.
(6) Colors invert; Ctrl+I does nothing. (7) As before (upstream).

**Q56 (D) A reload keeps what is selected (bug after Q53).** Flag on,
Just Light, a drawing (a photo is best). (1) Free-form select a part; wait
2 s; reload (F5). (2) The same with a rectangle selection, after moving it
aside a bit. -> (1) The picture is whole, nothing cut out (the selection
itself is gone). (2) The part sits where it was moved; where it came
from: color 2, as after a normal move.

**Q57 (D) Big pencil and brush follow the pointer (Q49).** Flag on, Just
Light, a big photo (e.g. 3000x2000), zoom to fit. Pencil at 150 px, then
248 px: fast strokes, zigzags; the same with the Brush (circle) at 248 px.
-> The stroke stays with the pointer, no trail chasing it; the stroke looks
as before (same shape and edges).

**Q58 (D) Size slider for shapes (D-037 amendment after Q52).** Flag on,
Just Light. (1) Pick Line, then Rectangle, Oval, Polygon. (2) Rectangle:
drag the Size slider to about the middle, then press arrow keys on it.
(3) Draw a rectangle. (4) Pick a size from the Size list (e.g. 3 px), then
drag the slider again. -> (1) The Size and Opacity sliders show for every
shape (as for the pencil). (2) A circle of the size shows in the middle of
the view while dragging and for a moment after a key; the tooltip says
e.g. "80px". (3) Its outline has that thickness. (4) The list sets 3 px
(the slider moves); the slider works again from there; a size off the list
checks nothing in the list.

**Q59 (D) Free-form selection outline (D-037 amendment after Q53).** Flag
on, Just Light, then Just Dark, a photo. (1) Free-form select a wavy
shape. (2) Zoom to 25 %, 100 %, 400 %. (3) Move it; drag a corner handle.
(4) Rotate right 90°, Flip horizontal (Image group). (5) Rotate > Custom
rotation 30°. (6) Classic theme: free-form select. -> (1) A
dashed line (black dashes on white) along the drawn path inside the dashed
box, clearly visible on dark and light parts. (2) One screen pixel wide at
every zoom. (3) It moves and stretches with the selection. (4) It turns
and mirrors with the content. (5) Only the box is left. (6) The box only,
as before.

**Q60 (D) Context menu icons (Q55 note).** Flag on, Just Light, then Just
Dark. Rectangle select a part, right-click it; open Rotate and Flip.
Compare with `captures/reference/just/context-menu.png`. -> Every item has
an icon on the left (Rotate 180° and Custom rotation none), centered in
its row, gray on disabled items; the labels line up as before. Say which
icons look off.

**Q61 (D) Sliders over the canvas area (Q56-Q60 note).** Flag on, Just
Light, a big photo (e.g. 3000x2000) at 100 %, scrolled to the middle.
(1) Pencil, then Fill, then Pencil again. (2) Scroll to the picture's left
edge; draw strokes into the gap between the two cards and above them.
(3) Drag the Size slider. -> (1) The sliders show and hide; the picture
and the scroll bars do not move. Compare with
`captures/reference/just/size-slider-win11.png`. (2) The picture shows
around and between the cards (no strip of their own); the strokes draw
there; a press on a card moves its slider only. (3) As before; the size
preview stays under the cards.

**Q62 (D) Rulers (D-037 D7).** Flag on, Just Light, then Just Dark, a
3000x2000 picture. (1) View > Rulers. (2) Zoom 21.5 % (type it), 50 %,
100 %, 200 %, 400 %, 800 %; scroll at each. (3) Ctrl+R twice. (4) Reload.
(5) Classic theme: Ctrl+R. -> (1) Rulers at the top and left; Rulers is
checked. (2) 0 at the picture's top-left corner, negative before it; a
label every 500, 200, 100, 50, 20, 10 px with 10 small marks between;
the left labels read bottom to top; they follow scrolling and zooming at
once. Compare with `grid-zoom50.png` ... `grid-zoom400.png`. (3) Off, on.
(4) Still on. (5) No rulers; Ctrl+R is upstream's Flip and Rotate.

**Q63 (D) Gridlines (D-037 D7).** Flag on, Just Light, a white
3000x2000 picture, then a photo. (1) View > Gridlines, then Ctrl+G twice.
(2) Zoom 21.5 %, 50 %, 82.5 %, 100 %, 200 %, 400 %, 800 %; scroll. (3) Draw,
select a part and move it, type some text. (4) Save as PNG and open it.
(5) Reload. (6) Classic theme, 400 %: View > Zoom > Show Grid; back to
Just. -> (1) Dashed gray lines over the picture only, not the area around
it; Ctrl+G turns them off and on. (2) Cells of 100 px at 21.5 %, 20 px at
50 % and 82.5 %, 10 px at 100 %, 5 px at 200 %, one per pixel from 400 %
(compare with the VM screenshots); the dashes move with the picture
when scrolling. (3) All works as usual; the grid lies over the
selection. (4) No grid in the file. (5) Still on. (6) Upstream's grid as
before; in Just only Just's grid shows.

**Q64 (D) Automatically hide toolbar (D-037 D7).** Flag on, Just Light.
(1) View > Automatically hide toolbar. (2) Show toolbar; pick the Eraser;
open the Brushes list and pick Airbrush. (3) Pencil, then click the
picture. (4) Click it again. (5) Show toolbar, then click the status bar.
(6) Reload. (7) Show toolbar; click the chevron at the toolbar's
bottom-right; open View. -> (1) The toolbar goes, the picture moves up to
the middle of the larger area; "Show toolbar" (an eye) appears after
Undo and Redo. Compare with `toolbar-hidden.png`. (2) The toolbar shows
over the canvas with a shadow; nothing moves; it stays while used. (3) It
goes away; nothing is drawn. (4) A dot is drawn. (5) It goes away. (6)
Still in this mode. (7) Always show toolbar again (checked in View); the
picture moves back down. Say whether in the VM the click that closes
the toolbar also draws, and which way the chevron points in each mode.

**Q65 (D) Toolbar button, View menu, title bar, What's new (D-037
amendment 2026-12-17).** Flag on, Just Light; then the installed app.
(1) View > Automatically hide toolbar. (2) Show toolbar; Hide toolbar;
Show toolbar again, pick the Pencil, click the picture. (3) Open View.
(4) Click Always show toolbar, open View again. (5) Installed app window:
Just Light, Just Dark, Use system setting (switch the KDE color scheme),
Classic Light. (6) Click the megaphone left of the gear; open Settings.
-> (1) No chevron anywhere on the toolbar; "Show toolbar" with an eye.
Compare with `captures/reference/hide-toolbar.png`. (2) While shown the
button reads "Hide toolbar" with a crossed-out eye and hides it; the
click on the picture hides the toolbar and draws a dot at once. (3) No
Zoom item; a check mark (no dot) at Automatically hide toolbar; Ctrl+0,
Ctrl+1, Ctrl+wheel still zoom. (4) The toolbar is back; the check mark
moved. (5) The title bar is light gray (#f3f3f3) / near black (#202020),
blending with the menu row, follows the system scheme; navy in Classic.
(6) Project News opens; Settings > About: see Q69.

**Q66 (D) View > Zoom, Fill tolerance (D-037 amendment 2026-12-17, Q65
and plan OK).** Flag on, Just Light, then Just Dark; the VM's
`fill-tolerance-test.png` (`captures/reference/just/`) opened in JSt.
(1) Open View, then its Zoom. (2) Pick each Zoom item. (3) Pick the Fill
tool. (4) Red as color 1; click the white cell at the left of the upper
row, then of the lower row; Undo twice. (5) Repeat (4) at 10, 25, 40, 50,
75 and 100 % (drag the slider; the value shows beside it). (6) Switch to
Classic Light, fill the same cell, Undo; back to Just Light. -> (1) Zoom
is first, with a magnifier icon, no divider below it; the submenu has
100% (Ctrl+0), Zoom in, Zoom out, Fit to window (Ctrl+1), as
`captures/reference/4-view-menu.png`. (2) Each zooms as its key does. (3)
One slider card with the Fill icon, thumb at the bottom; hovering says
"Tolerance: 0%". (4) Only the white cell turns red, in both rows. (5) The
red reaches as far as in `captures/reference/fill-*.png` (upper / lower
row: 10 %: 4 / 7 cells, 25 %: 10 / 16, 40 %: 15 / 26, 50 %: 19 / all,
75 %: 28 / all, 100 %: the whole picture, black included). (6) Classic
fills only the white cell, whatever the slider said; back in Just the
slider still shows its value. A fill of a 3000 x 2000 picture takes well
under a second at every tolerance.

**Q67 (D) Canvas cursors (D-037 amendment 2026-12-17, plan P2).** Flag on,
Just Light, then Just Dark; a picture with a black area. Hover the
picture with each tool: Pencil, Fill, Text, Eraser, Color picker,
Magnifier, Selection, Free-form, Line, Rectangle, each brush (Brushes
list). Then Classic Light, the same tools. -> Just: Pencil, Fill (paint
drop at the bottom left), Color picker (solid black) and Magnifier are
small black outline icons like the toolbar's, white inside, with a white
edge visible on black; Text the system I-beam; Selection, Free-form and
the shapes a thin crosshair with a small hollow circle; brushes and the
Eraser a small dotted crosshair over the colored stamp preview, as
`captures/reference/brush-100px.jpg`. Each tool draws where its tip or
center points (pencil and picker: the tip; fill: the drop; magnifier: the
lens center). Sharp on a HiDPI screen (Android). Classic: upstream's Win98
cursors, unchanged.

**Q68 (D) Image Properties, Resize and Skew (D-037 D8).** Flag on, Just
Light, then Just Dark. (1) Ctrl+E on a new picture. (2) Inches, then
Centimeters, then Pixels. (3) Width 0, Enter. (4) Width 400, Height 300,
OK; Undo. (5) Ctrl+E, Transparent, OK; erase a bit. (6) Open a PNG from
disk, Ctrl+E; Cancel. (7) Save (Ctrl+S), Ctrl+E. (8) Toolbar Resize and
skew: Horizontal 50; Pixels; OK. Undo. (9) Again: click the lock, Horizontal
200, Skew Horizontal 15, OK. (10) Select a part, canvas menu > Resize, 50,
OK. (11) Classic Light: Ctrl+E, then Image > Stretch/Skew. -> (1) "Image
Properties" as `captures/reference/image-properties-unsaved.png`: Last
Saved and Size on disk "Not Available", Resolution "96 DPI"; Units, Image
size with Default, then Transparency; no Black and white; OK (accent) and
Cancel in a footer. (2) The size in inches / cm (96 per inch), back in
pixels. (3) A bubble on Width; the window stays. (4) 400 x 300; Undo
brings the old size. (5) The eraser leaves transparency (checkerboard).
(6) The file's date and time (year in full) and its size (e.g. 2.9KB).
(7) Now and the saved size. (8) As `7-resize-and-skew.png`: lock on
(accent); Vertical follows to 50; Pixels shows the same size in px; the
picture halves. (9) Vertical stays 100; the picture is twice as wide plus
the slant. (10) Only the selection shrinks. (11) Upstream's Win98 windows.

**Q73 (E1) Text bar (D-044).** Flag on, Just Light. (1) Text tool (T),
drag a box on the picture. (2) Type "Hello", Ctrl+B, type " bold", Ctrl+B,
Ctrl+I, Ctrl+U, type " more". (3) Click Strikethrough, then Align center,
then Align right. (4) Check Background fill, then uncheck it. (5) Size:
type 30, Enter; then pick 12 from its list; type 300, Enter. (6) Font:
open the list, pick another font; type the first letters of a font in the
field, Enter. (7) Click the picture outside the box (the text goes on the
picture), Ctrl+Z, Ctrl+Y. (8) Draw a new box, Ctrl+U: the page source must
not open. (9) With a box open, switch to Classic Light (View > Themes),
then back to Just Light. (10) Just Dark: a box again.
-> (1) The bar shows already with the tool (D-044 Am. 1), floating over
the top of the canvas area, centered, as
`captures/reference/6-text-tool-typing.png`: font, size, B, I, U, S,
three alignments, Background fill (off). No Win98 Fonts window. (2)
"bold" bold, "more" italic and underlined; the B/I/U buttons show their
state. (3) The text struck through, then centered, then right-aligned in
the box; one alignment pressed at a time. After each click the cursor is
still in the text: typing goes on. (4) The box gets the Colour 2
background, then transparent again. Transparent selection (Selection
menu) does not change. (5) 30, then 12; 300 becomes 256; no Enter
ever adds a line to the text. (6) The text
changes font; the field shows its name. (7) The text is on the picture as
it looked; the bar stays (Text tool still on). Undo and redo work. (8) Only underline toggles.
(9) Classic: the Win98 Fonts window shows, the text is no longer struck
through or centered (Win98 Paint has neither); back in Just the bar is
back and so are both. (10) The bar in dark colors.

**Q74 (E1) Text bar after Q73 (D-044 Am. 1).** Flag on, Just Light.
(1) Pick the Text tool (T); click Italic in the bar; drag a box on the
picture; type "Hi". (2) Click Strikethrough, Align center, Align right,
Background fill (twice), Bold, each with the mouse; type "!" after each
without clicking the box. (3) In the size field type 40, Enter; type "?".
(4) Open the size list, scroll to its end. (5) Click the picture outside
the box, then pick the Pencil. -> (1) The bar is there before any box;
"Hi" is italic. (2) Every click takes effect and the "!" goes into the
text each time: the caret never leaves the box. (3) 40 pt, and "?" lands
on the same line (Enter adds no new line). (4) The list ends with 72, 96,
128, 172, 256, as `fonts3.png`. (5) The text goes on the picture, the bar
stays; with the Pencil it goes. If (2) still needs a click: mouse or
touchpad, and is the caret visible after the click?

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

## Publishing (D-038)

**Q69 (D) Settings > About.** Flag on, Just Light, then Just Dark: the
gear. Click each link, then Donate, then Send feedback. -> As Windows 11
(`captures/reference/1-about-settings-L.png`): "About JuStPaint",
"JuStPaint 1.7.0", "🄯 2026 WiN - Wszystko i Nic. All rights reversed."
(the copyleft sign, a mirrored C - not a box or a question mark),
"Based on JS Paint by Isaiah Odhner."; four links stacked, dark blue (Light)
/ light blue (Dark), underlined on hover: License Terms (the GPL text),
Privacy Policy, JS Paint License (MIT, Isaiah Odhner), Third-Party Software
Acknowledgements - each in a new tab, also offline. Below them two
buttons: "Donate", then "Send feedback" on its right. Donate opens nothing
and shows "Donate - Coming soon!" (hover and click). "Send feedback" opens
the JuStPaint issues page on GitHub in a new tab.

**Q70 (D) Privacy Policy.** Help > About Paint > Privacy Policy; read it.
-> Plain text, readable, no strange characters; what it says matches what
the app does (only its own server; GitHub Pages note; autosaves and
settings on the device; Manage Storage; issues link).

## Keys (D-039)

**Q71 (D) Keys in windows, Settings and text fields.** Win98 UI (Classic
Light): Brush tool, draw a stroke. Open in turn Help > About Paint, Edit >
History (Ctrl+Shift+Y), File > Manage Storage, Image > Attributes, Image >
Stretch and Skew; in each click its title bar, then press +, -, Ctrl+"+",
Ctrl+"-", Ctrl+Z, Ctrl+A, Delete. In Attributes also type in the Width
field, then Ctrl+A, Ctrl+Z, Delete. Then flag on, Just Light, Brush, a
stroke: the gear (click it with the mouse and press the keys; then Tab
into the page and press them again), File > Image properties (Ctrl+E), the
Resize button, Edit > History, File > Manage storage. Also in a window:
F1, Ctrl+R, Ctrl+L. Click the gear again and press Escape. Finally close
the window, click the picture, press Ctrl+Z.
-> In every window nothing happens to the picture or the tool: no brush
size change, no size preview in the middle, no undo, no Select All, nothing
deleted, and the page does not zoom on Ctrl+"+"/"-". F1 opens no help
page, Ctrl+R does not reload, Ctrl+L does not jump to the address bar.
Escape closes Settings. In text fields the keys edit only the text. After the window is closed (or with the History
window open but the picture clicked) Ctrl+Z undoes as before.

**Q72 (D) Release 1.7.0, Project News (D-042).** Server 8700, a normal
(not private) window. In DevTools > Application > Local Storage delete the
key "jspaint latest news seen", then reload twice (the second load uses
the new version). Win98 UI (Classic Light):
-> Help > About Paint shows "Version 1.7.0". The status bar shows "NEW
Version 1.7.0". A click opens Project News with four entries, newest
first: Version 1.7.0 (2026-12-21), 1.6.0 (2026-12-12), 1.5.0 (2026-12-11)
and "Version 1.0.0 - First version" (2026-12-11); read the texts. The
indicator is gone and stays gone after a reload.
Then set the key to `1.6.0` in Local Storage (a user updating from 1.6.0)
and reload: NEW is back. Open Extras > Project News: NEW goes at once.
Set the key to `1.6.0` again, flag on, theme Just Light, reload:
-> the megaphone (left of the gear) has a small blue dot. Click it: News
opens and the dot goes; after a reload it stays gone. Switch to Classic
Light: no NEW in the status bar. Just Dark: the dot is visible too.
Then the smoke list: menus, tools, paste, crop, rotate, save, the four
themes, autosave restore after a reload.
