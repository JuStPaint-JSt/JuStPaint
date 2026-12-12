# Windows 11 Paint inventory for the "Just" UI (v2.0, D-031, D-036)

Status: **DRAFT - stage A.** Built from Microsoft sources where they exist
and from knowledge of the app; every row marked `VM` must be confirmed (or
corrected) in the owner's Windows 11 26H2 VM. Reference screenshots go to
git-ignored `captures/reference/` and are never committed (Microsoft UI).

- Paint app version in the VM: **TODO (Settings > About Paint)**.
- Sources (`MS`):
  [Paint release notes](https://learn.microsoft.com/en-us/windows-insider/release-notes/apps/paint) (updated 2026-11-06);
  Windows Insider blog:
  [2023-06-01 dark mode, zoom](https://blogs.windows.com/windows-insider/2023/06/01/updated-paint-app-for-windows-11-begins-rolling-out-to-windows-insiders-with-dark-mode-and-zoom-improvements/),
  [2023-09-18 layers, transparency](https://blogs.windows.com/windows-insider/2023/09/18/paint-app-update-adding-support-for-layers-and-transparency-begins-rolling-out-to-windows-insiders/),
  [2024-03-13 size slider](https://blogs.windows.com/windows-insider/2024/03/13/paint-update-begins-rolling-out-to-windows-insiders/),
  [2025-09-17 opacity, projects](https://blogs.windows.com/windows-insider/2025/09/17/paint-snipping-tool-and-notepad-app-updates-begin-rolling-out-to-windows-insiders/).
  Microsoft's Paint shortcut page could not be fetched (404), so the
  shortcut list is `VM` throughout.

## Legend

| Status | Meaning |
|---|---|
| **map** | exists in the engine; Just only gives it Windows 11 UI |
| **new** | new UI behavior built in v2.0 (D-031) |
| **dummy** | button exists, "Coming soon!" tooltip, no action (D-036); engine work in v2.1 (or v3 for Layers) |
| **omit** | never shown: AI, cloud, account, or impossible in a browser |
| **ours** | JSt / JS Paint feature with no Windows 11 counterpart; kept, restyled |

Source column: `MS` = confirmed by a Microsoft page above, `VM` = to
confirm in the VM, `ref` = visible in `captures/reference/win11-paint-main.png`.

## 1. Window layout (top to bottom)

| Element | Windows 11 Paint | Status | Src | Engine / note |
|---|---|---|---|---|
| Title bar | "Untitled - Paint" | map | ref | browser/PWA title, already "<file> - JuStPaint" |
| Menu row, left | File, Edit, View; Save; Share; Undo, Redo | map (Share: omit) | ref | |
| Menu row, right | update badge, What's new, account, Settings gear | Settings: new; rest omit | ref | |
| Toolbar | groups Selection, Image, Tools, Brushes, Shapes, Colours, Copilot, Layers; collapse chevron at right | see 3 | ref | Copilot: omit |
| Left of canvas | Size slider; Opacity slider | size: map; opacity: dummy | ref, MS | size = pencil/brush/eraser/airbrush/stroke size |
| Canvas area | white canvas on gray, centered, 8 resize handles, scrollbars | map | ref | upstream has 3 handles (right, bottom, corner): check VM |
| Rulers | top and left, pixels | new | VM | View > Rulers, Ctrl+R |
| Status bar | cursor position, selection size, canvas size "768 x 480px", Fit to window, zoom dropdown, zoom out, slider, zoom in | map + new | ref | |
| Narrow window | groups collapse into dropdowns | new | VM | screenshots at ~1000, 800, 600 px wide |

## 2. Menus (`VM` unless marked)

### File
| Item | Shortcut | Status | Engine |
|---|---|---|---|
| New | Ctrl+N | map | `file_new` |
| Open | Ctrl+O | map | `file_open` |
| Import to canvas > From a file | - | map | paste from file (`paste_image_from_file`) |
| Import to canvas > From a scanner or camera | - | omit | |
| Recent images | - | VM: decide | upstream "Recent File" is a no-op placeholder |
| Save | Ctrl+S | map | `file_save` |
| Save as > PNG / JPEG / BMP / GIF / Other format | Ctrl+Shift+S? / F12? | map | `file_save_as` with a preset format |
| Save as project (.paint) | - | omit (proprietary format; layers) | MS 2025 |
| Print > Print / Page setup / Print preview | Ctrl+P | map | upstream Print, Page Setup, Print Preview |
| Share | - | omit | |
| Set as desktop background, lock screen | - | omit | browser cannot |
| Image properties | Ctrl+E | map | `image_attributes`, Fluent dialog |
| About Paint | - | ours | About JuStPaint (Settings page) |
| Exit | Alt+F4 | map | as v1.5 |
| *Manage Storage (autosaves)* | - | ours | placement proposal: File menu |

### Edit
| Item | Shortcut | Status | Engine |
|---|---|---|---|
| Undo / Redo | Ctrl+Z / Ctrl+Y | map | |
| Cut / Copy / Paste | Ctrl+X / C / V | map | |
| Paste from (file)? | - | VM | |
| Select all, Invert selection, Delete | Ctrl+A, -, Del | map (Invert selection: new) | invert selection = complement of a free-form selection: check cost |
| *History* | Ctrl+Shift+Y | ours | placement proposal: Edit menu |

### View
| Item | Shortcut | Status | Engine |
|---|---|---|---|
| Zoom > Zoom in / Zoom out | Ctrl+PgUp / Ctrl+PgDn | new | `set_magnification` (fractional zoom already works) |
| Zoom > 100% / Fit to window | Ctrl+0? / ? | new | "fit to screen" is MS 2023 |
| Rulers | Ctrl+R | new | |
| Gridlines | Ctrl+G | map | `toggle_grid` (upstream draws the grid only at >= 400 %: check VM) |
| Status bar | - | map | |
| Full screen | F11 | new | VM: image-only view (like View Bitmap) or the whole UI? |
| Thumbnail | - | VM | upstream has one |

### Settings page (gear)
| Item | Status | Src |
|---|---|---|
| App theme: Light / Dark / Use system setting | map (Just Light / Just Dark / System) | MS 2023 |
| Classic interface: the four Win98-family themes | ours (D-036) | - |
| Language | ours (upstream Language menu) | - |
| About (version, licenses, Libraries) | ours | - |
| Project News | ours | - |

## 3. Toolbar groups

| Group | Items | Status | Engine |
|---|---|---|---|
| Selection | Rectangle, Free-form; Select all; Invert selection; Transparent selection; Delete | map (Invert: new) | select tools, `tool_transparent_mode` |
| Selection | Remove background | omit | AI-like (MS 2023 post links it) |
| Image | Crop (Ctrl+Shift+X) | new | crop canvas to selection bounds |
| Image | Resize and skew (Ctrl+W): percentage/pixels, keep aspect ratio, skew degrees | map | `image_stretch_and_skew` + pixel mode: check VM dialog |
| Image | Rotate/flip: right 90, left 90, 180, flip vertical, flip horizontal | map | `rotate`, flip |
| Tools | Pencil, Fill, Text, Eraser, Color picker, Magnifier | map | ref |
| Brushes | Brush | map | round brush shape |
| Brushes | Calligraphy brush 1, Calligraphy brush 2 | map | upstream diagonal brush shapes |
| Brushes | Airbrush | map | |
| Brushes | Oil brush, Crayon, Marker, Natural pencil, Watercolor brush (Stamp? release notes 2026) | dummy | v2.1 |
| Shapes | Line, Curve, Oval, Rectangle, Rounded rectangle, Polygon | map | |
| Shapes | Triangle, Right triangle, Diamond, Pentagon, Hexagon, arrows (4), stars (4-, 5-, 6-point), callouts (3), Heart, Lightning | dummy | v2.1 |
| Shapes | Outline / Fill: none, solid | map | upstream fill styles (outline, fill, both) |
| Shapes | Outline / Fill: crayon, marker, oil, natural pencil, watercolor | dummy | v2.1 |
| Colours | Colour 1 / Colour 2 | map | primary / secondary |
| Colours | 20 basic + 10 custom slots | map | palette: VM exact colors (own values measured from screenshots are facts, not assets) |
| Colours | Edit colours (spectrum, hex, RGB/HSV) | new UI | engine `edit-colors.js` logic reused |
| Copilot | - | omit | |
| Layers | Layers panel, background, Ctrl+Shift+B/H/C | dummy | v3 (MS 2023, 2024) |
| Text (contextual) | font, size, B, I, U, strikethrough, fill background | map (strikethrough: VM vs engine) | `$FontBox` features |

## 4. Zoom

- Presets in the dropdown, a slider with finer steps, custom value, Fit to
  window (MS 2023). Numeric range and preset values: **VM**.
- Ctrl+wheel and touchpad pinch zoom at the cursor (already in the engine).

## 5. Keyboard shortcuts (all `VM`)

Ctrl+N, Ctrl+O, Ctrl+S, F12 (Save as?), Ctrl+P, Alt+F4, Ctrl+Z, Ctrl+Y,
Ctrl+A, Ctrl+X, Ctrl+C, Ctrl+V, Del, Ctrl+Shift+X (Crop), Ctrl+E (Image
properties), Ctrl+W (Resize and skew), Ctrl+R (Rulers), Ctrl+G
(Gridlines), F11 (Full screen), Ctrl+PgUp / Ctrl+PgDn (zoom), Ctrl+B /
Ctrl+I / Ctrl+U (text), Ctrl+"+" / Ctrl+"-" (size?), arrows (move a
selection by 1 px, MS app shortcut page), Shift+F10 (context menu), Esc,
F10 / Alt (access keys). In a browser tab the reserved keys (Ctrl+W, Ctrl+N,
Ctrl+PgUp/PgDn...) get fallback labels as in v1.5 (D-032); in an app window
the real keys work.

## 6. Context menu on the canvas (`VM`)

Cut, Copy, Paste, Select all, Invert selection, Delete, Crop, Rotate,
Flip, Resize, Invert color.

## 7. Win98-family features with no Windows 11 counterpart

Not shown in Just unless the VM shows a counterpart: 12 brush shapes
(only round + calligraphy map), eraser/magnifier fixed sizes (slider
instead), Edit > Copy To / Paste From, Clear Selection, Image > Clear
Image, Draw Opaque (-> Transparent selection), Colors > Get Colors / Save
Colors, View > Tool Box / Color Box / Text Toolbar, View Bitmap, Custom
zoom dialog, Black and white mode. They stay in the Win98 family.

## 8. Screenshot checklist for the owner (VM)

Save as `captures/reference/<name>.png`, Light and Dark where marked (L/D).

1. Settings > About Paint (app version) and the whole Settings page (L/D).
2. Main window, maximized (L/D); window ~1000, ~800, ~600 px wide.
3. File menu, every submenu open (Import to canvas, Save as, Print).
4. Edit menu; View menu with the Zoom submenu.
5. Selection, Rotate/flip, Brushes, Shapes dropdowns; Shapes with a shape
   selected (outline/fill controls).
6. Text tool active, with text being typed (text toolbar).
7. Image properties (Ctrl+E), Resize and skew (Ctrl+W), Edit colours
   (expanded), Save-changes prompt on New.
8. Rulers + gridlines on, zoomed to 800 %; status bar with a selection.
9. Zoom dropdown open; zoom slider at minimum and maximum (with the % shown).
10. Full screen (F11).
11. Right-click context menu on the canvas, with and without a selection.
12. Hover tooltip of one toolbar button (tooltip style and text format,
    e.g. "Pencil (P)?").
13. A list of shortcuts that work: try every key from section 5 and note
    what happens (a text note is enough).
