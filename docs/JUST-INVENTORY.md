# Windows 11 Paint inventory for the "Just" UI (v2.0, D-031, D-036)

Status: stages A-D and E1-E6 are built (D-036, D-037, D-044, D-052, D-054,
D-056 - D-059). Confirmed in the
owner's VM: Windows 11 26H2, **Paint 11.2609.441.0**, display language
en-GB (so the VM says "Colours", "Centre"; JSt keeps US English like
upstream: "Colors", "Center"). Reference screenshots: git-ignored
`captures/reference/` (never committed - Microsoft UI); file names below.

Sources: `VM` = owner's screenshots (file name given) or owner's check;
`MS` = Microsoft pages:
[Paint release notes](https://learn.microsoft.com/en-us/windows-insider/release-notes/apps/paint),
[2023-06-01 dark mode, zoom](https://blogs.windows.com/windows-insider/2023/06/01/updated-paint-app-for-windows-11-begins-rolling-out-to-windows-insiders-with-dark-mode-and-zoom-improvements/),
[2023-09-18 layers](https://blogs.windows.com/windows-insider/2023/09/18/paint-app-update-adding-support-for-layers-and-transparency-begins-rolling-out-to-windows-insiders/),
[2024-03-13 size slider](https://blogs.windows.com/windows-insider/2024/03/13/paint-update-begins-rolling-out-to-windows-insiders/),
[2025-09-17 opacity, projects](https://blogs.windows.com/windows-insider/2025/09/17/paint-snipping-tool-and-notepad-app-updates-begin-rolling-out-to-windows-insiders/).

## Legend

| Status | Meaning |
|---|---|
| **map** | exists in the engine; Just only gives it Windows 11 UI |
| **new** | new UI behavior built in v2.0 (D-031) |
| **dummy** | shown, "Coming soon!" tooltip on hover and click, no action (D-036); engine in v2.1 (Layers: v3) |
| **omit** | never shown: AI, cloud, account, or impossible in a browser |
| **ours** | JSt / JS Paint feature with no Windows 11 counterpart; kept, restyled |

## 1. Window layout (`2-mainwindow-L/D`)

| Element | Windows 11 Paint | Status | Engine / note |
|---|---|---|---|
| Menu row, left | File, Edit, View; Save; Share; Undo, Redo | map (Share: omit) | Undo/Redo are only here and in the keys, not in Edit |
| Menu row, right | What's new (megaphone), account, Settings gear | What's new, Settings: new (D-037); account: omit | |
| Toolbar | Selection, Image, Tools, Brushes, Shapes, Colours, Copilot, Layers | see 3 | Copilot: omit; Layers: dummy |
| Left of canvas | two vertical sliders in cards: Size (top icon: lines), Opacity (top icon: drop) | Size: map; Opacity: v2.1 (D-071) | shown for pencil, brushes, eraser; here Size for shapes too (their thickness, D-037) |
| Canvas area | gray (dark: near-black) background, white canvas centered, 8 handles | map | upstream drags 3 of them (right, bottom, corner) |
| Rulers | top + left, pixels, 0 at the canvas edge, negative to the left; labels every 100 px at 82.5 %, every 10 px at 800 % (`8-rulers-gridlines`, `8-zoom800`) | new | |
| Gridlines | visible at **any** zoom, spacing adapts: cells of 100 px at 21.5 %, 20 at 50 %, 10 at 100 %, 5 at 200 %, 1 from 400 %; dashed 2 px gray / 2 px half as strong (`grid*.png`, D-037 D7) | new | upstream draws the grid only at >= 400 % |
| Status bar | pointer position; selection size "116 x 28px"; canvas size "768 x 480px"; file size "Size: 2.9KB" (after save); Fit to window button; zoom dropdown "82.5%"; zoom out; slider; zoom in | map + new | |
| Selection | dashed frame, 8 handles, **rotate handle** above; floating mini-bar under it (Generative erase, Remove background) | map; rotate handle: ours (D-081; shapes: D-072 Am. 1); mini-bar: omit (AI only) | `selection-rotate`, `12-hoover-pencil`, `11-context-menu-with-selection` |
| Tooltips | dark rounded box, "Pencil (P)", "Fill (B)" (`12-hoover-*`) | new | letters for the other tools: section 9 |

## 2. Menus

### File (`3-file-menu`, `3-import-to-canvas`, `3-recent`, `3-save-as`, `3-print`, `3-set-as-desktop-background`)
| Item | Shortcut | Status | Engine |
|---|---|---|---|
| New | Ctrl+N | map | `file_new` |
| Open | Ctrl+O | map | `file_open` |
| Import to canvas > From a file | - | map | `paste_image_from_file` flow |
| Import to canvas > From scanner or camera | - | omit (disabled in VM too) | |
| Recent > file list | - | ours: the last 10 drawings from the autosave, with small pictures (D-079) | `just-recent.js`; browser: no lasting access to files in Brave |
| Save | Ctrl+S | map | `file_save` |
| Save as > PNG / JPEG / BMP / GIF picture, Other format | F12 | map | `file_save_as` with a preset format; Other format = the full dialog |
| Save as project | Ctrl+Shift+S | done (D-098) | `file_save_as` with the format of a project; its window has one type, "Microsoft Paint Project File (*.paint)" |
| Print > Print / Page setup / Print preview | Ctrl+P | map | upstream Print, Page Setup, Print Preview |
| Share | - | omit | |
| Set as desktop background > Fill / Tile / Centre | - | omit | browser cannot |
| Image properties | Ctrl+E | map | `image_attributes`, new layout (section 5) |
| Exit | Alt+F4 | map | as v1.5 (app window) |
| *Manage Storage* | - | ours | proposal: File menu, after Print |

### Edit (`4-edit-menu`)
| Item | Shortcut | Status |
|---|---|---|
| Cut / Copy / Paste | Ctrl+X / Ctrl+C / Ctrl+V | map |
| Copy visible layers | Ctrl+Shift+C | dummy (v3) |
| *History* | Ctrl+Shift+Y | ours (proposal: Edit menu) |

### View (`4-view-menu`)
| Item | Shortcut | Status | Engine |
|---|---|---|---|
| Zoom > 100% | Ctrl+0 | new | `set_magnification(1)` |
| Zoom > Zoom in / Zoom out | Ctrl+PageUp / Ctrl+PageDown | new | fractional zoom already works |
| Zoom > Fit to window | Ctrl+1 | new | |
| Rulers | Ctrl+R | new | |
| Gridlines | Ctrl+G | new (any zoom) | |
| Status bar (check) | - | map | |
| Always show toolbar / Automatically hide toolbar (radio) | - | new | no chevron, as in the current Paint (Q65) |
| Full screen | F11 | map | image only, no UI (`10-fullscreen`) = upstream View Bitmap |
| Thumbnail | - | map | upstream thumbnail window |

### Canvas context menu (`11-context-menu*`)
Cut, Copy, Paste, Copy visible layers (dummy), Crop (Ctrl+Shift+X), Select
all (Ctrl+A), Invert selection, Delete (Delete), Remove background (v3.3),
Generative erase (omit), Rotate >, Flip >, Resize (Ctrl+W), Invert colour
(Ctrl+Shift+I). Crop/Invert selection/Delete are disabled without a
selection.

### Settings page (gear; `1-about-settings-L/D`)
| Item | Status |
|---|---|
| Back arrow + "Settings" title; full page replacing the canvas | new |
| Appearance > App theme (expander): Light / Dark / Use system setting | map (Just Light / Just Dark / System) |
| Manage your AI generated work (watermark) | omit |
| About Paint: version, session id, copyright, Licence Terms, Privacy Policy, Third-Party Software Acknowledgements, Send feedback | ours: version, our credits (D-003), licenses, Privacy Policy, Send feedback (D-038); no session id |
| *Classic interface: the four Win98-family themes* | ours (D-036) |
| *Language* | ours (upstream Language menu) |

## 3. Toolbar groups

| Group | Items (VM) | Status | Engine |
|---|---|---|---|
| Selection (`5-selection`) | split button; menu: Rectangle, Free-form, Select all (Ctrl+A), Invert selection, Transparent selection (toggle), Delete (Delete) | map; Invert selection: new | select tools, `tool_transparent_mode` |
| Image (`5-rotate`, `5-flip`) | Crop; Rotate > Rotate right 90°, Rotate left 90°, Rotate 180°, Rotate customised; Remove background; Flip > Flip vertical, Flip horizontal; Resize and skew (large button) | map; Crop: new; Remove background: v3.3, without AI (D-062) | Rotate customised = upstream rotate by angle |
| Tools (`6-text-tool`) | Pencil (P), Fill (B), Text, Eraser, Colour picker, Magnifier | map | Row 1: Pencil, Fill, Text; row 2: Eraser, Color picker, Magnifier (D-059). Eraser: left white (the canvas), right the selected color into the other (D-065). Magnifier: there 10 points per click, 25 from 200 %, 50 from 600 %, right button out (D-056); JSt: 10, 20 ... 50, 75, 100 ... 600, 650 ... 1000 % (D-061) |
| Brushes (`5-brushes-L/D`) | Brush, Calligraphy brush, Calligraphy pen, Airbrush, Oil brush, Crayon, Marker, Natural pencil, Watercolour brush (each with a stroke preview) | map; each with a size and an Opacity of its own | soft edges: `src/just/just-brush.js` (D-070); the five with a texture: `src/just/just-ribbon.js` (D-078) |
| Shapes (`5-shapes*`) | scrolling gallery, 23: Line, Curve, Oval, Rectangle, Rounded rectangle, Polygon, Triangle, Right triangle, Diamond, Pentagon, Hexagon, Right/Left/Up/Down arrow, 4-, 5-, 6-point star, Rounded rectangular callout, Oval callout, Cloud callout, Heart, Lightning | map | first 6: the engine's; other 17: `src/just/just-shapes.js`, outlines measured from the VM (D-077); all 23 drawn as there, at every thickness (D-080 Am. 2) |
| Shapes options | Outline: No outline, Solid outline, Crayon, Marker, Oil brush, Natural pencil, Watercolour brush; Fill: No fill, Solid fill, same 5; Thickness: 1, 3, 5, 8 px (enabled once a shape is chosen) | map; textured: `src/just/just-shape-textures.js`, recorded in the VM (D-080 Am. 1); thickness up to 248 px with the Size slider | upstream fill styles + stroke sizes; previews in the lists (D-059); "none" for both: empty; 5 px at every start |
| Colours | Colour 1 / Colour 2 (large circles); 10 x 3 grid: row 1 black, gray, dark red, red, orange, yellow, green, blue, indigo, purple; row 2 white, light gray, brown, pink, gold, light yellow, lime, light turquoise, blue-gray, lavender; row 3 ten custom slots (dashed); Edit colours (rainbow + "+"). The selected one is the main color: left button; the other: right button. File > New keeps which one is selected | map | exact values: measured from the screenshots (facts, not assets); `color-slots.js` (D-064) |
| Copilot | - | omit | |
| Layers | Layers panel button | dummy (v3) | |
| Text (`6-text-tool*`) | floating bar over the top of the canvas area, shown with the tool: font, size, Bold, Italic, Underline, Strikethrough, align left/center/right, Background fill (checkbox); the text box has a rotate handle | map: font, size, B, I, U; Strikethrough, alignment: new, Just only; Background fill: Just's own setting, off at first (D-044, stage E1); the text has the selected color, 1 or 2, Background fill the other (D-045 Am. 4) | `src/just/just-text-bar.js`; styles per selection: `just-text-editor.js`, formatted pasting: `just-text-html.js` (D-045); rotate handle: recorded in the VM (D-087) |

## 4. Zoom

- Status bar: Fit to window button, dropdown with presets, -/slider/+.
  Default view of a new image: fit (82.5 % in the VM window).
- Ctrl+PageUp/PageDown, Ctrl+0 (100 %), Ctrl+1 (Fit), Ctrl+wheel and
  pinch (engine has these).
- Up to at least 800 %; the slider at 800 % is not at its end (`8-zoom800`).
  Exact min/max and the preset list: section 9.

## 5. Dialogs

| Dialog | Windows 11 Paint (VM) | Status |
|---|---|---|
| Image Properties (`7-image-properties`) | File Attributes: Last saved, Size on disk, Resolution (96 DPI); Units: Inches / Centimetres / Pixels; Image size: Width, Height, Default; OK / Cancel | map (upstream Attributes has the same data), new layout; a wrong value: red frame, OK gray (`invalid-selection`, D-060) |
| Resize and Skew (`7-resize-and-skew`) | Resize: Percentage / Pixels, Horizontal, Vertical, aspect-ratio lock toggle; Skew: Horizontal, Vertical (degrees); OK / Cancel | map (`image_stretch_and_skew`); Pixels mode + lock: new |
| Edit colours (`7-edit-colours`) | spectrum square (hue, saturation), preview, value slider, hex field, RGB/HSV dropdown, three value fields; Basic colours 4 x 12; Customised colours 4 x 6 + "+"; OK / Cancel | done (E2, `just-edit-colors.js`): own window; custom colors are kept across sessions (D-044) |
| Save changes (`7-save-changes`) | "Do you want to save your work?" / "There are unsaved changes in "<path>"." / Save, Don't save, Cancel | done (E3, D-052): upstream's prompt in these words, styled in `just.css` |

## 6. Keyboard shortcuts (every key pressed in the VM, 2026-12-27, Paint 11.2609.441.0; ours: D-097)

- **File and view:** Ctrl+N, O, S, P; F12 Save as; Alt+F4; Ctrl+E Image properties; Ctrl+W Resize and skew; Ctrl+R Rulers; Ctrl+G Gridlines; F11 Full screen
  (any key leaves it); Ctrl+PageUp / PageDown and Ctrl+"+" / "-" on the main keyboard zoom; Ctrl+0 100 %, Ctrl+1 Fit; Page Up / Down, Home / End, Ctrl+Home /
  End move the view. Ctrl+Shift+S is Save as project; F12 in a project, too.
- **Tools:** P, B, T, E, and S (again: Rectangle / Free-form), I and Z (again: the tool before). Ctrl+"+" / "-" on the numpad: the size, or twice / half
  the selection.
- **Edit:** Ctrl+Z, Y, X, C, V, A, Ctrl+Insert, Shift+Insert, Shift+Delete. Cut and Copy with nothing selected: the whole picture (the active layer).
  Ctrl+Shift+X Crop, Ctrl+Shift+I Invert color.
- **Selection, open shape:** arrows 1 px, also with Shift or Ctrl; Alt+arrows resize by 10 px, Ctrl+Alt+arrows by 1 (the top left corner stays); Space puts
  it down; Escape takes everything back; Delete; Shift+F10 the menu. Dragged with Ctrl a copy stays, with Shift a trail; a corner with Shift keeps the
  proportions.
- **Text:** Ctrl+B, I, U; Ctrl+L, E, R (J there too); Ctrl+Shift+">" / "<" the size; Ctrl+Space puts it down; Escape throws it away. The keys of File and
  View work in it.
- **Pencil with Shift:** a straight line, level, upright or at 45 degrees; the first few pixels decide which, for the whole stroke.
- **Layers:** Ctrl+Shift+N new, Ctrl+Shift+C Copy visible layers, Ctrl+H hide, Ctrl+Shift+H hide the background, Ctrl+Shift+B its color, Ctrl+Shift+PageUp /
  PageDown move, Ctrl+Shift+Delete. Also with the panel closed.
- **Not in ours:** the letters over the toolbar after Alt; Tab through a selection's handles, which the arrows then move; the arrows that move the mouse
  pointer (a page cannot). **Only in ours:** Enter, Backspace, F4, Ctrl+Shift+Z, Alt+Backspace, Ctrl+Shift+Y, Ctrl+F, Ctrl+"[" "]" "," ".", "+" / "-" alone.
- In a browser tab the reserved keys (Ctrl+W, Ctrl+N, Ctrl+PageUp / PageDown) get other labels, as in v1.5 (D-032); in the app window the real ones work.

## 7. Win98-family features with no Windows 11 counterpart

Not shown in Just (they stay in the Win98 family): 12 brush shapes (only
round + calligraphy map), fixed eraser/magnifier sizes (slider instead),
Edit > Copy To / Paste From, Clear Selection, Repeat, Image > Clear Image,
Draw Opaque (-> Transparent selection), Colors > Get Colors / Save Colors,
View > Tool Box / Color Box / Text Toolbar, Custom zoom dialog, Black and
white mode, Set As Wallpaper.

## 8. Dummies (D-036) - checked by a test

Layers button; Edit > Copy visible layers (and its context menu item);
(Text: Strikethrough and alignment are real since stage E1, D-044.)

## 9. Zoom presets, narrow windows, tool letters (owner, stage C)

1. Zoom (`9-zoom-expanded`, `9-minimal-zoom`, `9-maximum-zoom`): range
   **10 % to 1000 %**; the dropdown is an editable field with a scrolling
   preset list 1000 %, 900 % ... 200 %, 100 %, and more below 100 % (not
   captured; JSt uses 75, 50, 25, 12.5, 10 %). The slider ends exactly at
   10 % and 1000 %.
2. Narrow windows (`9-less-width*`, `9-shorter-toolbar*`,
   `9-shortest-toolbar`): the Shapes gallery shrinks first (fewer columns),
   then groups fold into one button each (icon + chevron, label below), in
   this order: Shapes, Image, Tools, Colors; Selection, Brushes and Layers
   are single buttons already. At the narrowest the status bar drops the
   canvas size, then the selection size. JSt does the same (`just.css`),
   7 to 3 columns of shapes first, and animates it (D-056).
3. Tool letters: Text (T), Eraser (E) (`9-tooltip-text`, `9-tooltip-eraser`),
   besides Pencil (P), Fill (B); Select (S), Color picker (I), Magnifier (Z). Brushes and Shapes have none (section 6).

## 10. Layers (v3; recorded in the VM on 2026-12-27, Paint 11.2609.441.0; the owner's screenshots `layers-*`)

Read from exact pixels: "Save as project" keeps every layer. Sizes at 100 %.

- **Panel:** a card of 106 px at the right, 12 px from the toolbar, the edge and the status bar; it takes 132 px from the canvas area. Closed at every
  start. Head: "+" (38 px, "Create new layer (Ctrl+Shift+N)"), a line. Tiles of 82 x 82, one every 94 px, the top layer first; the picture fitted into
  80 x 80 on a checkerboard; the active one has a frame in the accent color; under the pointer a black frame and an eye at the top right, which hides the
  layer without choosing it. The background is the last tile: 82 x 82 gray with a swatch of 56. The list scrolls.
- **A layer's menu** (right click; does not choose it): Hide layer / Show layer (Ctrl+H), Duplicate layer, Merge down, Move up (Ctrl+Shift+PageUp), Move down
  (Ctrl+Shift+PageDown), Delete layer (Ctrl+Shift+Delete). Gray: with one layer all but the first two; Merge down and Move down on the lowest, Move
  up on the highest. The background's: Hide background (Ctrl+Shift+H), Change color (Ctrl+Shift+B). No opacity for a layer.
- "+" and Duplicate put the new layer over the active one, and it becomes active. No limit up to 137. Delete: the one below becomes active, or
  the new lowest.
- **Merge down** takes the pixels of both, hidden or not; the result is as visible as the lower one was, and active.
- **The active layer only:** all drawing, Fill, the eraser (see-through, whatever Color 2 is), Copy, Select all, and Flip and Invert color of a selection. **All
  layers, hidden ones too:** Flip, Invert color, Rotate, Resize, Skew and Crop of the picture (outside of a free-form crop: see-through on all). New room and
  corners are see-through.
- **What is seen:** the Color picker (nothing there: Color 1 stays), Copy visible layers (Ctrl+Shift+C; with a selection only that part).
- What floats (a selection, a shape) lies at the level of its layer and goes into the one it was made on.
- **Undo** is one history over all layers; hiding, moving, adding, merging, the background are steps. (Choosing a layer is one too and clears Redo.)
- **Active layer hidden:** a yellow bar "Active layer hidden - You will not be able to draw on the canvas" with "Show layer"; nothing draws or picks.
- **Moving by hand:** the tile follows the pointer, the others fade to half and shrink to 78 px and make room; the list scrolls at its edges.
- **Saving:** Save as asks "Save as flattened image?" (Save as project file, Continue, Cancel); Ctrl+S on a named PNG does not. The layers stay.
- An opened opaque picture is one opaque layer over white; of a PNG with transparency the background is hidden. A new canvas is an empty layer over white.
- Thumbnails change a moment after the stroke. **.paint** is a HEIF file with one deflated BGRA picture for each layer (`captures/vm/steps/paint-file.mjs` reads it; ours: `app/src/paint-codec.js`). It has no
  place for hidden layers and the active one: opened, all show and the top one is active. The panel stays closed.
- Not copied: open text that vanishes when a layer is chosen, thumbnails that go stale, a JPEG that turns black without its background.
