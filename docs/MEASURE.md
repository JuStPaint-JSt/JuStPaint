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
| Installed (precache) | the sum of the files in the `PRECACHE` list of `app/sw.js`: all of `app/` except `sw.js` itself |
| Download | the live GitHub Pages copy, a fresh browser profile, DevTools > Network with "Disable cache" off, first visit, wait until the Service Worker has installed; the sum of the transferred (compressed) bytes, `sw.js` included |

1.7.0 (2026-12-20): on disk 2,448,823 B in 178 files; precache
2,441,256 B in 177 files. Estimate for the download, not for the README:
gzip -9 of the precache files 762,962 B, Brotli 667,781 B.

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

Do it for each column: Windows 11 Paint; JuStPaint, Win98 UI (Settings or
Extras > Themes: Classic Light); JuStPaint, Just UI (Just Light, flag on,
see the README); JS Paint.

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
