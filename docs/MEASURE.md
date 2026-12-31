# Measuring JuStPaint

How the numbers in the README's Performance section are measured (D-040).
Only measured numbers go into the README, each with its date and versions.
Repeat the procedure exactly when comparing versions.

## 1. Size (development machine)

Three different sizes; the README uses the precache size as "the size" of
the app, because that is what an installed copy stores on the device.

| Size | Method |
|---|---|
| On disk | `du -sb app` and `find app -type f \| wc -l` |
| Installed (precache) | the sum of the files in the `PRECACHE` list of `app/sw.js`: all of `app/` except `sw.js` itself and the picture of the browser's install window |
| Download | the live GitHub Pages copy, a fresh browser profile, DevTools > Network with "Disable cache" off, first visit, wait until the Service Worker has installed; the sum of the transferred (compressed) bytes, `sw.js` included |

2.0.0 (2026-12-24): on disk 1,862,122 B in 187 files (the picture of the install window: 34 KB).

1.8.0 (2026-12-22): on disk 1,758,881 B in 181 files; precache
1,741,059 B in 180 files; gzip -9 of each file 605,551 B.

1.7.0 (2026-12-20): on disk 2,448,823 B in 178 files; precache
2,441,256 B in 177 files. Estimate for the download, not for the README:
gzip -9 of the precache files 762,962 B, Brotli 667,781 B.

**Memory of pictures** is not in any process's PSS: canvases live in GPU
buffers (on an integrated GPU: ordinary RAM).

**Comparing two versions** (D-051): the scripts in `scripts/bench/` take app
folders as `name=folder` and run them in turn. An older version:
`git archive v1.7.0 app | tar x -C /tmp/v170`.

| Script | Measures |
|---|---|
| `start.mjs` | start time, JS heap, memory of all browser processes |
| `warm-start.mjs` | the start of an installed copy, from the Service Worker's cache; give it a second copy of the same folder to see the noise |
| `undo-memory.mjs` | memory after 50 strokes on 3072x2048, GPU buffers included |
| `frames.mjs` | frame times and page layouts on a CPU slowed down 4x |
| `big-picture.mjs` | frame times by picture size, up to 24 million pixels |
| `animations.mjs` | the Just UI with its animations on and off: memory, CPU, frames, delays |
| `switches.mjs` | the animations and the recent drawings, both on and both off: memory |
| `size-slider.mjs` | frames while the Size slider is dragged with a shape open |
| `text.mjs` | typing in an open text box: main thread per letter, delay, memory with giant letters |
| `save-png.mjs` | saving a photo as PNG: until the file is there, and how long the app stands still |
| `layers.mjs` | the frames of a stroke, the wait after it and the change to another layer, by the number of layers |
| `phone.mjs` | frame times while two fingers zoom and move a picture and one draws, on a slowed-down phone |
| `animation-ends.mjs` | whether every way in and out begins and ends as the page looks at rest (what differs jumps) |
| `project.mjs` | saving and opening a big Paint project: how long, and how long the window stands still |
| `film-start.mjs` | every frame painted during a start (flashes) |
| `start-coverage.mjs` | what a start downloads and how much of it runs |
| `compare-libs.mjs` | `app/lib/` against `vendor/` (D-050) |

## 2. Memory, CPU and start time (Windows 11 virtual machine)

Windows 11 Paint, JuStPaint (Win98 UI and Just UI) and JS Paint, one
after another in the same VM, with the same test picture.

### 2.1 Prepare the VM (once)

1. Note the VM: RAM, number of vCPUs, the host CPU. Display 1920x1080,
   scaling 100 %. Close every other app; after a login wait 2 minutes
   before measuring.
2. Note the versions:
   - Windows: `winver` (version and build);
   - Paint: Paint > Settings (gear) > About Paint;
   - Microsoft Edge: `edge://version`;
   - JuStPaint: Help > About Paint;
   - JS Paint: Help > About Paint on <https://jspaint.app/> (the current
     upstream version, not 1.1.0).
3. Edge, `edge://settings/system`: **Startup boost** off; **Continue
   running background extensions and apps when Microsoft Edge is closed**
   off. `edge://settings/system` or Performance: **Efficiency mode** off. No
   extensions.
4. The test picture: `node scripts/make-test-image.mjs test-3000x2000.png`
   on the development machine, then copy it to the VM's Desktop. It is
   3000x2000, generated (no photo), SHA-256
   `b60c61053764515906066b31130ce5375ffd71b6c2f4ee2d7b9626fadd723576`
   (made with Node 26; another zlib may give other bytes of the same
   picture).
5. JuStPaint: open the GitHub Pages copy in Edge, install it (address bar
   install icon, or ... > Apps > Install this site as an app), start it
   once and close it: the first start stores the app.
6. JS Paint: open <https://jspaint.app/> in Edge, install it the same way,
   start it once and close it.
7. Task Manager > **Details** tab > right-click a column header > Select
   columns: tick **Memory (private working set)**.

### 2.2 What counts as one app's memory

- **Windows 11 Paint:** the sum of **Memory (private working set)** of all
  its processes in Details.
- **The web apps:** only the one app window open in Edge, nothing else.
  The sum of **Memory (private working set)** of **all** `msedge.exe`
  processes: the browser engine is part of what the web app needs, as
  Paint's own processes are part of Paint. Also note the app's renderer
  alone: Edge's Browser task manager (Shift+Esc), the row with the app's
  title, its **Process ID** column; find the same PID in Details.

### 2.3 One run

Do it for each column: Windows 11 Paint; JuStPaint, Win98 UI (Settings >
Classic interface > Classic Light); JuStPaint, Just UI (as it starts); JS Paint.

1. **Start time:** start a screen recording (Win+Alt+R, Xbox Game Bar),
   click the app's icon in the Start menu or taskbar, wait until the empty
   canvas shows, stop the recording. In the recording, the time from the
   click to the canvas showing.
2. Wait 30 s. Memory **A0 (empty)**.
3. File > Open the test picture. Wait 30 s. Memory **A (after opening)**.
4. Brush, its biggest size, black: **5 strokes** across the whole picture,
   left edge to right edge, one under the other. Wait 30 s. Memory
   **B (after 5 strokes)**.
5. **CPU when idle:** do nothing for 30 s and note the highest CPU value
   of the app's processes in Details.
6. Close the app; do not save.

Memory and CPU: **3 runs** per column; start time: **5 runs**. Report the
median. Wait 1 minute between columns.

### 2.3a First numbers from the owner's VM (2026-12-24, Q110)

Not the whole procedure above, but enough to say what may not be claimed:

| | Windows 11 Paint | JuStPaint 2.0.0 in Edge |
|---|---|---|
| Start, click to ready, 3 runs, from a recording | 1.7, 1.9, 2.2 s | 2.1, 2.2, 2.7 s (Edge starting too) |
| Memory in Task Manager > Details | about 86 MB | about 120 MB, all `msedge.exe` |
| The app's package | 436.4 MB | about 2 MB (without the browser) |

### 2.4 Results (to fill in)

Date: ______ VM: ______ GB RAM, ______ vCPU, host CPU ______
Windows: ______ Edge: ______

| | Windows 11 Paint ______ | JuStPaint ______ Win98 UI | JuStPaint ______ Just UI | JS Paint ______ |
|---|---|---|---|---|
| Start time, runs 1-5 (s) | | | | |
| Start time, median (s) | | | | |
| A0 empty, runs 1-3 (MB) | | | | |
| A after opening, runs 1-3 (MB) | | | | |
| B after 5 strokes, runs 1-3 (MB) | | | | |
| Renderer only at B, median (MB) | - | | | |
| CPU when idle, highest (%) | | | | |
| Notes | | | | |

## 3. Start, memory and network (development machine)

`scripts/measure-runtime.mjs` (method in its header comment): headless
Brave Origin, a fresh profile per run, every request outside the origin
aborted, `python -m http.server` (no compression) on 127.0.0.1.

### 3.1 2026-12-20: JS Paint 1.1.0 vs JuStPaint 1.7.0 (Win98 UI, Just UI)

- Versions: JS Paint 1.1.0 (`ref/jspaint-1.1.0`, pristine release);
  JuStPaint 1.7.0 at commit "test: wait for the Just preview frame after a
  stroke" (before the 1.7.0 tag). Brave Origin 159.1.101.66.
- Machine: Intel i5-8250U (4 cores, 8 threads), 16 GB RAM, CachyOS, on AC
  power. Load average 0.55 at the start, 1.28 at the end; a desktop Brave
  session (14-16 processes) stayed open, the VM and other heavy programs
  were closed.
- Command, 4 rounds in ABBA order (23:23-23:29):
  `node scripts/measure-runtime.mjs ref/jspaint-1.1.0:8702 app:8703 app:8704:just-light.css --no-bench --rounds=4`
- "Win98 UI" = the app's default then (theme "System", light here, Just flag
  off). "Just UI" = `just-light.css` with the Just dev flag (D-036). Since 2.0 Just is
  the default: the Win98 UI needs its theme named, e.g. `app:8703:modern.css` (D-067).
- Values: median (min-max). Start times: 5 runs per round, n=20. Heap and
  PSS: one value per round, n=4. Raw output: `captures/measure/` (not in
  the repo).

| | JS Paint 1.1.0 | JuStPaint 1.7.0, Win98 UI | JuStPaint 1.7.0, Just UI |
|---|---|---|---|
| Cold start, no cache (ms) | 525 (513-544) | 351 (336-385) | 317 (302-334) |
| Warm start, installed (ms) | - (no Service Worker) | 217 (209-228) | 164 (160-171) |
| JS heap after load (KiB) | 4,431 (4,407-4,431) | 3,392 (3,373-3,392) | 3,350 (3,341-3,350) |
| JS heap after 50 strokes (KiB) | 5,601 (5,580-5,601) | 4,606 (4,587-4,606) | 4,589 (4,581-4,589) |
| Renderer PSS (KiB) | 154,278 (151,027-155,420) | 130,287 (129,731-132,333) | 114,213 (112,966-114,476) |
| Requests at start (ready / +3 s) | 113 | 61 / 62 | 70 / 71 |
| Bytes received at start | 4,069,325 | 1,048,630 | 1,223,219 |
| Requests outside the origin (aborted) | 23 | 0 | 0 |

Reading the table:

- The cold start, warm start and PSS ranges of the three columns do not
  overlap. The heap difference between Win98 UI and Just UI (about 1 %) is
  within noise; both are clearly below JS Paint 1.1.0.
- JS Paint 1.1.0's outside requests: news images (postimg), tool images
  from raw.githubusercontent.com and fonts.googleapis.com. In a normal
  browser they would load; here they were aborted, so its real start
  downloads more than the table shows.
- The start network does not include the Service Worker's precache
  download (it runs in its own worker), so these are not "download size".
- The precache stores both interfaces whichever one is used (section 1).

Files loaded at start only in one UI (from the same run setup):

- Only Win98 UI: `images/cursors/pencil.png`, `images/modern/vista-tools.png`,
  `images/new.gif`.
- Only Just UI: `images/just/cursors/pencil.png`, `images/just/icons.svg`,
  `src/just/` (8 files), `styles/themes/just.css`, `styles/themes/just-light.css`.
- With the Just UI on, the Win98 interface code still loads
  (`win98-chrome.js`, `$ToolBox.js`, `$ColorBox.js`, `menus.js`, os-gui,
  98.css, the theme CSS); only its DOM is not built. The Just code loads
  only when the Just UI is on (dynamic `import()`).

### 3.2 2026-12-22: 1.8.0, after the optimization (D-047 - D-050)

The same machine and script, `ref/jspaint-1.1.0:8702 app:8703
app:8704:just-light.css --no-bench --rounds=4`, commit `55c425e`, Brave Origin
159.0.8154.107. Median (min-max).

| | JS Paint 1.1.0 | Win98 UI | Just UI |
|---|---|---|---|
| Cold start, no cache (ms) | 534 (525-574) | 270 (261-289) | 286 (277-306) |
| Warm start, installed (ms) | - | 142 (138-156) | 148 (141-203) |
| JS heap after load (KiB) | 4,431 (4,431-4,431) | 3,120 (3,097-3,123) | 3,230 (3,225-3,233) |
| JS heap after 50 strokes (KiB) | 5,600 (5,599-5,601) | 4,482 (4,457-4,485) | 4,551 (4,546-4,554) |
| Renderer PSS (KiB) | 146,210 (144,938-149,200) | 79,318 (78,408-82,050) | 79,839 (78,963-81,786) |
| Requests at start (ready / +3 s) | 113 | 57 / 59 | 64 / 65 |
| Bytes received at start | 4,069,325 | 819,818 | 974,291 |
| Requests outside the origin (aborted) | 23 | 0 | 0 |

All processes of the browser, with the GPU on (`scripts/bench/start.mjs`, 9
rounds; other numbers than above: another way to start the browser):

| | Start (ms) | All processes (MB) | Processes |
|---|---|---|---|
| JS Paint 1.1.0 | 722 (697-897) | 369 (360-375) | 11 |
| 1.7.0, Win98 UI | 413 (396-426) | 347 (342-351) | 11 |
| now, Win98 UI | 275 (268-290) | 316 (312-321) | 10 |
| 1.7.0, Just UI | 372 (361-401) | 350 (347-353) | 11 |
| now, Just UI | 280 (273-297) | 326 (318-326) | 10 |

A 3072x2048 picture (`undo-memory.mjs`), the page's process + GPU buffers
(MB; a single run, the buffers include the browser's own caches):

| Strokes | JS Paint 1.1.0 | 1.7.0, Win98 UI | now, Win98 UI | now, Just UI |
|---|---|---|---|---|
| 0 | 178 + 280 | 109 + 281 | 102 + 317 | 101 + 411 |
| 50 | 1,382 + 676 | 114 + 1,745 | 111 + 373 | 116 + 689 |

Just UI on a CPU slowed down 4x (`frames.mjs`, 2 rounds): dragging the whole
3072x2048 picture as a selection, 95 % of the frames under 333-350 ms in
1.7.0, under 17 ms now; page layouts per zoom step 11 -> 6.

An empty tab alone takes about 57 MB of the page's process: that part no
change here can reduce.

### 3.2a 2026-12-24: 2.0.0

The same machine and script (Brave Origin 159.0.8154.113), but **not a quiet one**: a virtual
machine took about 13 % of the CPU, and a browser was open. So only side by side: PSS counts
shared pages by how many processes share them, and every page here, JS Paint's too, is about
40 MiB over 3.2. Median (min-max); first series 4 rounds, second one 3.

| | JS Paint 1.1.0 | 2.0.0, Just (default) | 2.0.0, Win98 UI | 1.8.0, Win98 UI | 1.8.0, Just |
|---|---|---|---|---|---|
| Series | 1 | 1 | 2 | 2 | 2 |
| Cold start (ms) | 543 (533-619) | 304 (288-308) | 265 (264-559) | 282 (279-286) | 288 (283-298) |
| Warm start, installed (ms) | - | 148 (147-149) | 139 (138-140) | 161 (146-179) | 150 (148-150) |
| JS heap after load (KiB) | 4,432 | 3,238 | 3,027 | 3,122 | 3,233 |
| JS heap after 50 strokes (KiB) | 5,600 | 4,586 | 4,388 | 4,487 | 4,554 |
| Renderer PSS (MiB) | 183 (182-183) | 121 (117-122) | 112 (77-113) | 113 (76-113) | 113 (74-115) |
| Requests at start (+3 s) | 113 | 63 | 57 | 59 | 66 |
| Bytes received at start | 4,069,325 | 966,137 | 770,217 | 820,994 | 975,467 |

After the last fixes (D-074, the code review; 2026-12-24, `start.mjs`, Just Light, 5 rounds each, with other
programs running): start 285 -> 294 ms, all processes 458 -> 459 MB, heap 3.0 MB as before: within the noise,
so the table stands.

2.0.0 has all of Just's new functions and starts like 1.8.0. A 3072x2048 picture after 50
strokes (`undo-memory.mjs`, a single run, the page's process + GPU buffers): JS Paint 1,346 +
1,080 MB, the Win98 UI 95 + 373, Just 103 + 627.

### 3.3 Interface files on disk (1.7.0, `du -sb` / `wc -c`)

| | Files | Bytes |
|---|---|---|
| Win98 UI only | `win98-chrome.js`, `$ToolBox.js`, `$ColorBox.js`, `menus.js` (\*), `classic`, `dark`, `modern`, `modern-dark`, `vista-esque` theme CSS, `images/new.gif`, `images/classic`, `images/dark`, `images/modern`, `images/cursors` | 536,387 |
| Just UI only | `src/just/` (8 files), `just.css`, `just-light.css`, `just-dark.css`, `images/just/` (13 files) | 189,109 |

(Since D-048 the Win98 code loads only with a Win98 theme, too.)

(\*) `menus.js` (27.6 KB) was partly shared: the Just UI uses its
`follow_window_shortcuts`. (Since 2026-12-28 the menus are in `win98-menus.js`.) Both sets are in every installed copy, so the
Just UI does not make the installed app smaller.

### 3.4 2026-12-22: the zoom animation (D-053)

Just UI, a 3072x2048 picture, `frames.mjs`, 2 rounds, 1.8.0 next to the
version after D-053. Frames shown during the same zooms (60 per second would
be about 85), and the longest one:

| CPU slowed down | 1.8.0 | after D-053 |
|---|---|---|
| 4 times | 77-79, 33 ms | 85-86, 17 ms |
| 6 times | 63-65, 33-50 ms | 76-85 (mostly 82-83), 33-50 ms |

Layouts in one zoom step: 6 -> 3 (in the animation 7 -> 2 a frame).

### 3.5 2026-12-22: big pictures (D-055)

Just UI, full CPU speed, `big-picture.mjs`, 1.8.0 -> after D-055: 95 % of the
frames were under (ms).

| Picture | Zoom out from 90 % | Zoom in from 20 % | Stroke at 20 % | Zoom out, all selected |
|---|---|---|---|---|
| 3000x3000 (9 MP) | 50 -> 17 | 17 -> 17 | 17 -> 17 | 33 -> 33 |
| 3700x3200 (11.8 MP) | 67-83 -> 17 | 50-67 -> 17 | 33 -> 17 | 50-83 -> 33 |
| 6000x4000 (24 MP) | 133-183 -> 17 | 100 -> 17 | 67 -> 17 | 117-183 -> 50 |

### 3.6 2026-12-22: what the animations cost (D-054, D-056)

Just UI, `animations.mjs`: 40 openings, closings and window sizes in about 35
seconds, with Settings > "Animations" off and on; median.

| | Off | On |
|---|---|---|
| Memory, all browser processes | 461 MB | 476 MB |
| GPU buffers | 113 MB | 157 MB |
| CPU time, all processes | 1.7 s | 3.0 s (30-65 ms per action; none when idle) |
| Late frames | 0.2 % | 0.2 % |
| Late frames, CPU slowed down 6 times | 3.7 % | 6.0 % |
| File menu shows after the click | 8 ms | 5 ms |
| Its items take a click after | 0 ms | 18 ms |
| Text bar shows after the click | 9 ms | 9 ms |

(A frame is 16.7 ms: nothing waits for an animation.)

### 3.7 2026-12-22: lighter animations (D-058)

Just UI, CPU slowed down 6 times, `animation-trace.mjs`, 3 rounds, medians: work
of the page's own thread per action (ms), before -> after D-058. The rest runs in
the browser's compositor and GPU threads.

| | Animations off | On, before | On, after |
|---|---|---|---|
| File menu opens and closes | 78 | 127 | 129 |
| A list opens and closes | 47 | 80 | 77 |
| Text, Fill, Pencil in turn | 124 | 307 | 281 |
| A window opens and closes | 94 | 198 | 195 |
| Settings and back | 125 | 167 | 165 |
| Window 1180 -> 700 -> 1180 px, 49 sizes | 1,635 | 2,396 | 1,920 |
| - late frames meanwhile | 15 % | 39 % | 28 % |

Only the last one changed beyond the noise. Of the frames of a menu sliding out
the page itself works in the first two and the last three; Chromium wakes it
about 40 ms before the end of every animation.

### 3.8 2026-12-23: Fill and Invert color (D-063)

Just UI, `heavy.mjs`: after a stroke, with the Undo step, until the result can be
seen; median, before -> after D-063 (ms).

| | 6000x4000 | the same, CPU slowed down 4 times | 1920x1080 |
|---|---|---|---|
| Fill, a big area | 1,516 -> 918 | 5,683 -> 3,457 | 50 -> 83 |
| Fill, a closed area of 300 px | 545 -> 116 | 1,722 -> 268 | 76 -> 83 |
| Fill, a closed area of 600 px, clicked in its corner | 550 -> 133 | 1,786 -> 284 | 67 -> 83 |
| Fill, a noisy photo, tolerance 20 % | 2,815 -> 1,388 | 10,783 -> 5,119 | 246 -> 133 |
| Shift + Fill | 840 -> 639 | 3,117 -> 2,234 | 91 -> 96 |
| Invert color | 638 -> 100 | 2,073 -> 117 | 94 -> 66 |

Of a big Fill at 6000x4000, about 460 ms are reading the pixels back from the graphics
card and 300 ms the filling itself. 1920x1080: a frame or two either way (17 ms each);
the work itself takes 57 ms, 55 of them reading.

### 3.9 2026-12-24: tools that look at the picture (D-063 Am. 3)

Win98 UI, a 4096x3072 picture, `first-moves.mjs`, median of 2, before -> after (ms):

| | The first 3 moves together | One move |
|---|---|---|
| Free-form select | 318 -> 1 | 0.7 -> 0.2 |
| Eraser, right button (color eraser) | 311 -> 33 | 0.9 -> 1.8 |
| Color picker | 191 -> 32 | 0.1 -> 2.8 |
| Magnifier, hovering (Win98 only) | 192 -> 2 | 10.4 -> 0.3 |

### 3.10 2026-12-25: v2.1's shapes and Recent, and what the switches save (D-079 to D-082)

Development machine, Just UI, with other work running, so only the medians count.

`start.mjs`, 5 rounds, 2.0.0 -> now: start 305 -> 309 ms, all processes 464 -> 467 MB, GPU buffers 150 -> 150 MB, JS
heap 3.0 -> 3.1 MB.

`switches.mjs`, 4 rounds: ten drawings of 3000x2000 in the autosave, File > Recent three times, then History.

| Settings > Animations and Remember recent drawings | Both off | Both on |
|---|---|---|
| Memory, all browser processes | 529 MB | 547 MB |
| GPU buffers | 137 MB | 163 MB |
| JS heap | 3.97 MB | 4.04 MB |

### 3.11 2026-12-26: 2.1.0

Development machine, Just UI, the VM and a desktop running, so only side by side. On disk about 1.97 MB in 197 files
(2.0.0: 1.86 MB in 187).

| | 2.0.0 | 2.1.0 |
|---|---|---|
| Cold start, `measure-runtime.mjs`, 3 rounds (ms) | 391 (378-433) | 396 (368-452) |
| Warm start, installed (ms) | 216 (198-246) | 219 (200-276) |
| JS heap after load (KiB) | 3,255 | 3,360 |
| All processes, `start.mjs`, 12 rounds (MB) | 343 | 345 |
| 3072x2048 after 50 strokes, page + GPU buffers (MB) | 105 + 680 | 112 + 660 |

**The Size slider with an open shape** (`size-slider.mjs`, 160 to 248 px; frames per second, before this and now):

| | Solid oval | Oval, Crayon | Oval, Oil brush |
|---|---|---|---|
| 683x384 | 31 -> 60 | 49 -> 60 | 50 -> 60 |
| 683x384, processor 4x slower | 22 -> 60 | 19 -> 41 | 17 -> 46 |
| 3000x2000 | 8 -> 59 | 15 -> 38 | 14 -> 41 |

Three things took the time: the picture stored for the history at every size (now once, when the slider is released), the
Win98 engine's way to draw an Oval, a stamp at every pixel of its line (now rows of pixels, D-080 Am. 2), and a strip
of the texture made anew for every size (above 128 px they share one).

Tried and dropped: asking for every module of Just at the start (`modulepreload`), as the Win98 UI does. Cold start 396 ->
409 ms, installed 219 -> 226, over a network with 50 ms delay 1338 -> 1382: the files are in each other's way.

### 3.12 2026-12-26: text and saving (D-085, D-086)

Development machine (i5-8250U), headless Brave Origin 159, before these two changes and after.

| `text.mjs`, Just | before | after |
|---|---|---|
| 8 letters of 1638 pt: GPU buffers of the browser (MB) | 1351 | 228 |
| 300 letters of 256 pt: the same (MB) | 430 | 231 |
| 30 letters at once into 8 giant ones, until shown (ms) | 284 | 30 |
| The same into 1500 letters, processor 4x slower (ms) | 488 | 226 |
| The same in 150 styles, 4x slower (ms) | 1168 | 320 |
| One letter in 150 styles, 4x slower, main thread (ms) | 51.5 | 38.8 |
| One letter in one style, 4x slower, main thread (ms) | 29.0 | 26.2 |

Of that last one about 7 ms are ours, the rest is the browser's: loading the SVG, layout, painting.

| `save-png.mjs`, a photo of 3000x2000 | before | after |
|---|---|---|
| The app stands still (ms) | 466 | 7 |
| The same, processor 3x slower (ms) | 1407 | 26 |
| Until the file is there (ms) | 594 | 597 |

(The slower processor counts only for the page's own thread, so for the whole time it would say too little.)

Also looked at, on a picture of 3000x2000: 24 other actions (rotate, flip, resize, skew, undo, redo, crop, clear, zoom, theme...) take one or
two frames; Copy 0.1 s, BMP 0.2 s, TIFF 0.15 s. Start: 287 -> 284 ms, memory the same.

### 3.13 2026-12-27: the phone version (D-090), development machine

Intel i5-8250U, Linux, Brave Origin 159. On a computer nothing changed: start 291 ms before and after (9 rounds, 2.2.0 against `f8ba3f2`), all
processes 283 and 284 MB, heap 3.1 MB. On disk +46.8 KB, 36 KB of it loaded only on a phone.

A phone's screen (360 x 740, scale 3), the processor 4 times slower, a picture of 1080 x 2400 (`phone.mjs`, 3 rounds):

| | median frame | 95 % under | longest |
|---|---|---|---|
| Two fingers zoom in | 16.7 ms | 16.7 ms | 33 ms |
| Two fingers move the picture | 16.7 ms | 16.7 ms | 17 ms |
| One finger draws | 16.7 ms | 16.8 ms | 50 ms |

### 3.14 2026-12-27: layers (D-094), development machine

A picture of 3000 x 2000, every layer painted on, the processor 4 times slower (`layers.mjs`): a frame of a stroke takes 16.7 ms (95 % under 16.7) with 1, 2 and
5 layers, the picture is ready 21 to 22 ms after the stroke, another layer is there after 16 ms.

### 3.15 2026-12-27: 3.0.0 against 2.5.0, development machine

Layers (D-094, D-095) and the keys (D-097), nothing of it used: start 286 -> 289 ms (7 rounds, 276-453 and 271-296), all processes 339 -> 338 MB, heap
3.1 -> 3.2 MB. On a processor 4 times slower zooming and dragging the whole picture stay at 16.7 ms a frame. On disk 2,047,527 -> about 2,114,000 B.
A virtual machine was idle beside it.

### 3.16 2026-12-27: Paint projects (D-098) and the animations' ends (D-095 Am. 3), development machine

Nothing of it used, against 3.0.0 (7 rounds, medians): start 291 -> 287 ms, all processes 348 -> 346 MB, heap 3.2 MB both; the project code loads with the
first project. A project of 4000 x 3000 with 5 layers full of grain, 90 MB (`project.mjs`): saved in 2.5 s, opened in 0.8 s; the window stands still for 10 and
130 ms at most. 1920 x 1080 with 3 layers, 9 MB: 0.23 s and 0.11 s. The layers panel coming and going costs what it did (`animation-trace.mjs`, processor
4 times slower: 106 -> 105 ms of work on the page for both ways, no late frame): the glitch was a wrong place, not extra work. A virtual machine was
idle beside it.

### 3.17 2026-12-28: the audit (dead code, duplicates, waste) against 3.1.0

The same machine. Side by side, in turns; median (min-max). The first four lines on battery (the processor at 800 MHz, about a sixth of its speed), the start of the
installed copy also on mains.

| Just | 3.1.0 | after the audit |
|---|---|---|
| Start, nothing stored yet (`start.mjs`) | 1403 (1344-1461) ms | 1280 (1169-1294) ms |
| Memory of all processes after it | 316 (312-316) MB | 305 (303-305) MB |
| Saving a photo of 3000x2000 as PNG (`save-png.mjs`) | 5.0 s, 1.43 MB | 2.9 s, 0.29 MB (a generated photo; real ones get 13 to 33 % smaller) |
| GPU buffers after 50 strokes on 3072x2048 (`undo-memory.mjs`, one run) | 490 MB | 341 MB |
| Installed copy until the toolbar is there (`warm-start.mjs`, 25 starts, on mains) | 141 (127-150) ms | 131 (126-155) ms |
| Files at the start, `app/` on disk | 65, 2,144,326 B | 59, 2,192,594 B, of it 117 KB pictures of What's new (2,280,193 B before the audit) |

- **A twin of the present version as the yardstick:** two copies of the same files differed by 1 ms in `warm-start.mjs`. By that the windows of Just that are loaded and made on
  demand give 8 of the 10 ms (kept). The start in the Win98 UI is the same as before.
- Measured and dropped: characters above U+00FF written as escapes, so that a script takes one byte per character in memory (nothing beyond 2 ms, no memory); static
  routes of the Service Worker for all files (193 -> 187 ms, inside the spread).

### 3.18 2026-12-28: the start in the Windows 11 VM

Paint 11.2609, Edge 159, the app installed from this build, offline; 4 vCPU, no graphics card. From the start of the program until the window looks as it stays, 5 rounds
in turns, median (min-max).

| Windows 11 Paint | JuStPaint, an Edge window open | JuStPaint, no Edge running | Edge alone, an empty page |
|---|---|---|---|
| 1.40 (1.32-1.88) s; 1.26 (1.23-1.72) s beside the third column | 1.77 (1.58-2.24) s | 3.01 (2.54-3.04) s | 1.53 (1.47-1.66) s |

- **Most of it is the browser:** Edge alone with an empty page takes longer than all of Paint.
- **On the development laptop** (i5-8250U, CachyOS, Brave Origin 159 already open with the owner's tabs, a window of the app's own, files from the cache): 0.32 (0.28-0.49) s
  from the start of the program until the app is painted, 7 starts; 0.21 s of it our page. The very first opening, with nothing stored: 0.9 s. Not measured there: with
  Brave closed.
- The stopwatch has to run inside the VM. Screenshots taken from the host stop the whole machine for each picture, and gave 4 to 9 s.

### 3.19 2026-12-28: the start with and without a running browser, next to JS Paint 1.1.0

`closed-start.mjs`, 9 rounds in turns, median (min-max), on mains: until the app is painted and its tools are there. Both apps were opened before, so
JuStPaint comes from the Service Worker and JS Paint from the browser's cache; its requests to other sites are cut off, which helps it.

| | Browser running: the page | No browser running: from the start of the program |
|---|---|---|
| JS Paint 1.1.0 | 308 (280-344) ms | 898 (769-925) ms |
| JuStPaint 3.2.0, Just | 92 (80-104) ms | 487 (454-504) ms |

- Without a window, so a real start takes a little longer: with a window in an open browser 0.32 s passed from the start of the program (3.18), 0.21 s of it the page.
- The browser's files were in memory; right after the computer was turned on it takes longer. To be compared only inside this table.

### 3.20 2026-12-28: Remove background (D-105), development machine

Pictures with real transparency (icons, logos, emoji, letters in 69 fonts) laid on a background, so that the right answer is known; the scripts are in
`captures/remove-background/`.

| Mean error of the opacity, 131 pictures | White | JPEG | Gray | Shadow | Gradient | Photo | Heavy noise |
|---|---|---|---|---|---|---|---|
| A fixed tolerance of 12 % | 3.6 % | 3.9 % | 4.7 % | 7.7 % | 5.0 % | 7.1 % | 10.4 % |
| Chosen from the rim | 2.1 % | 1.8 % | 2.4 % | 2.2 % | 0.9 % | 4.2 % | 6.0 % |

- **Closed parts in the background's color:** the inside of letters goes in 97.4 % of 2685, of line icons in 81 % of 569. White parts of emoji, icons and logos stay in 97 to
  99 % of 1950. Holes in drawings of several colors mostly stay white (34 % of the emoji's 690 go): a drawing keeps its white when in doubt.
- **Time** (`final.mjs time`; to find it, and to cut it out):

| | A drawing | A page full of text | A photo |
|---|---|---|---|
| 1920x1080 | 0.23 + 0.03 s | 0.45 + 0.04 s | 0.20 + 0.02 s |
| 4000x3000 | 1.5 + 0.1 s | 3.1 + 0.2 s | 1.1 + 0.1 s |
| 6000x4000 | 2.9 + 0.3 s | 6.0 + 0.6 s | 2.2 + 0.3 s |

- **The owner's laptop** (i7-2670QM of 2011, CachyOS, by hand, 2026-12-31), a 12.5 MP photo from a phone, by TLP profile: Performance 1.5 s, Balanced 2 s, Power Saver 2.5 s.
- **3.3.0 beside 3.2.0** (`start.mjs`, Just Light, 9 rounds, 2026-12-31): start 273 (259-285) and 264 (257-276) ms, all processes 308 and 308 MB, JS heap 3.0 MB both: no
  difference beyond the spread. On disk 2,250,227 B in 222 files (3.2.0: 2,206,219 B).
