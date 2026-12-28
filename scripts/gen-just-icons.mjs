// Dev-only: builds the Just UI icon sprite (D-036) from Fluent UI System
// Icons (MIT, npm dev-dependency @fluentui/svg-icons).
//   node scripts/gen-just-icons.mjs   (or `npm run icons`), then `npm run sw`
// Writes app/images/just/icons.svg: one <symbol> per icon, used in the app as
// <svg><use href="images/just/icons.svg#pencil"/></svg>. The symbols have no
// fill of their own, so the icons take the text color (currentColor).
// To add an icon: add a line below (our id -> Fluent file name), rerun.
//
// Color (D-057): as in Windows 11 Paint, the toolbar's icons are partly colored,
// the same icons in menus are not. A colored part is filled with
// var(--just-ink-..., <without color>); just.css sets those only in the toolbar.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../node_modules/@fluentui/svg-icons/icons/", import.meta.url));
const OUT = fileURLToPath(new URL("../app/images/just/icons.svg", import.meta.url));

/** @param {string} name a Fluent icon's paths @param {string} [style] */
const fluent = (name, style = "regular") => {
	const svg = readFileSync(`${SRC}${name}_20_${style}.svg`, "utf8");
	const match = svg.match(/<svg[^>]*viewBox="0 0 20 20"[^>]*>([\s\S]*)<\/svg>/);
	if (!match) throw new Error(`unexpected SVG: ${name}`);
	return match[1].trim();
};
/** A part under the outline: only color. */
const under = (ink, d) => `<path fill="var(--just-ink-${ink}, none)" d="${d}"/>`;
/** A part of the icon itself: in color, or in the text color. */
const colored = (ink, d) => `<path fill="var(--just-ink-${ink}, currentColor)" d="${d}"/>`;
/** Our own drawings, where Fluent has none: thin lines like its. */
const lines = (d, more = "") => `<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"${more} d="${d}"/>`;
/** The same in color. */
const colored_lines = (ink, d) => lines(d).replace('"currentColor"', `"var(--just-ink-${ink}, currentColor)"`);
/** The `d` of a Fluent icon with a single path. */
const path_of = (name, style) => fluent(name, style).match(/ d="([^"]+)"/)[1];
/** Cuts a path where a subpath begins: `start` is that point, for its relative "m". */
const cut = (d, move, start) => {
	const at = d.indexOf(move);
	if (at < 0) throw new Error(`no "${move}" in the path: Fluent changed the icon`);
	return [d.slice(0, at), `M${start}${d.slice(at + move.length)}`];
};
const [resize_frame, resize_picture] = cut(path_of("resize_image"), "m-17 1", "1 12.5");
const [flip_top, flip_bottom] = cut(path_of("flip_vertical"), "M16 17.5", "16 17.5");
const [zoom_plus, zoom_glass] = cut(path_of("zoom_in"), "m0-3.5", "8.5 2");
const [layer_top, layer_rest] = cut(path_of("layer"), "M3.06 9.65", "3.06 9.65");
const [layer_middle, layer_bottom] = cut(layer_rest, "m0 2.45", "3.06 12.1l"); // ("l": lines follow a relative "m")
const [shapes_circle, shapes_square] = cut(path_of("shapes"), "m3 5", "10.5 8");
const [, copy_front] = cut(path_of("copy"), "m8-5", "15 2");
/** Four small squares in a dashed one: `full` of them filled. */
const squares = (full) => fluent("square_hint") + [[6, 6], [11, 6], [6, 11], [11, 11]].map(([x, y], i) =>
	`<rect x="${x + 0.5}" y="${y + 0.5}" width="2" height="2" rx=".5" stroke="currentColor" fill="${full.includes(i) ? "currentColor" : "none"}"/>`).join("");

/** Our id -> Fluent icon (20 px, regular), or our own composition. */
const ICONS = {
	"save": "save",
	"undo": "arrow_undo",
	"redo": "arrow_redo",
	"settings": "settings",
	"language": "local_language",
	"back": "arrow_left",
	"select": "square_hint",
	"free-form": { body: lines("M9 3.3c3.2-.9 5.2.9 5.4 3.5.2 2.2 2.6 2.3 2.6 5.2 0 3.2-3 4.7-6.6 4.7-4.5 0-7.4-2.6-7.4-6.6 0-3.4 2.5-5.8 6-6.8z", ' stroke-dasharray="2.2 1.9"') },
	"cut": "cut",
	"copy": "copy",
	"paste": "clipboard_paste",
	"copy-layers": { body: `<path d="M7 6H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h4a3 3 0 0 0 3-3h-1a4 4 0 0 1-4-4z"/><path d="${copy_front}"/>` },
	"invert-colors": "dark_theme",
	"select-all": { body: squares([]) },
	"invert-selection": { body: squares([0, 3]) },
	"delete": "delete",
	"crop": "crop",
	"remove-background": "video_background_effect",
	"rotate": { body: under("blue", "M16 10.41V16H5.82z") + fluent("rotate_right") },
	"rotate-left": "rotate_left",
	"rotate-180": { body: '<path d="M3.5 3.5 8.5 16.5V7z"/>' + lines("M16.5 16.5 11.5 3.5V13z") },
	"rotate-custom": "arrow_rotate_clockwise",
	"flip": { body: `<path d="${flip_top}"/>` + colored("blue", flip_bottom) },
	"flip-horizontal": "flip_horizontal",
	"resize": { body: `<path d="${resize_frame}"/>` + colored("blue", resize_picture) },
	"pencil": { body: under("yellow", path_of("edit", "filled")) + fluent("edit") },
	"fill": { body: under("blue", "M3.2 11h9.1l-4.2 4.19a.5.5 0 0 1-.7 0z") + under("orange", "M16.02 11.4a.6.6 0 0 0-1.04 0l-1.65 2.82a2.51 2.51 0 1 0 4.34 0z") + fluent("paint_bucket") },
	"text": { body: lines("M4.5 16.5 10 3l5.5 13.5M6.5 11.5h7") },
	"eraser": { body: under("pink", path_of("eraser", "filled")) + fluent("eraser") },
	"pick-color": { body: under("blue", path_of("eyedropper", "filled")) + fluent("eyedropper") },
	"magnifier": { body: colored("blue", zoom_plus) + `<path d="${zoom_glass}"/>` },
	"tools": "wrench_screwdriver",
	"brush": { body: '<path opacity=".55" d="M6.7 11.5h6.6c-.4 2.3-1.6 4.2-3.3 5.7-1.7-1.5-2.9-3.4-3.3-5.7z"/>' + lines("M5.5 2.8h9M6 2.8l.4 7c.2 3 1.6 5.5 3.6 7.4 2-1.9 3.4-4.4 3.6-7.4l.4-7M6.2 5.6h7.6M8.2 5.6v2.6M10.2 5.6v1.5") },
	"shapes": { body: colored("blue", shapes_circle) + `<path d="${shapes_square}"/>` },
	"outline": { body: colored_lines("blue", "M11 5H5a2 2 0 0 0-2 2v6.5a2 2 0 0 0 2 2h2.5") + lines("M9.5 15.5l.6-2.7 6-7a1.4 1.4 0 0 1 2.1 1.8l-6 7z") },
	"shape-fill": { body: colored_lines("blue", "M11.5 5H15a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V12") + lines("M6.5 1.8v1.7l3.7 3.7-3.5 3.5a.8.8 0 0 1-1.1 0L3.2 8.3a.8.8 0 0 1 0-1.1zM3.2 7.2h7M12.5 8.8c.8 1 1.2 1.7 1.2 2.3a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.3 1.2-2.3z") },
	"thickness": { body: colored_lines("blue", "M9.5 4.5H16a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2H4.5A2 2 0 0 1 2.5 14") + lines("M2.5 5.5c3.5 0 5 1.5 9 1.5", ' stroke-width=".8"') + lines("M2.5 8c3.5 0 5 1.5 9 1.5", ' stroke-width="1.3"') + lines("M2.5 10.8c3.5 0 5 1.5 9 1.5", ' stroke-width="1.9"') },
	"colors": "color",
	"layers": { body: `<path d="${layer_top}"/>` + colored("blue", layer_middle) + `<path d="${layer_bottom}"/>` },
	"chevron-down": "chevron_down",
	"size": "line_thickness",
	"opacity": "drop",
	"zoom-in": "zoom_in",
	"zoom-out": "zoom_out",
	"fit": { body: fluent("full_screen_maximize") + '<circle cx="10" cy="10" r="3" fill="none" stroke="currentColor"/>' },
	"pointer": "cursor",
	"eye": "eye",
	"eye-off": "eye_off",
	"megaphone": "megaphone",
	"canvas-size": "frame",
	"animation": "slide_transition",
	"link": "link", // Resize and Skew: keep the aspect ratio (D8)
	"add": "add", // Edit colors (E2)
	// Layers (D-095)
	"add-circle": "add_circle",
	"info": "info",
	"move-up": "arrow_up",
	"move-down": "arrow_down",
	// Text bar (D-044)
	"bold": "text_bold",
	"italic": "text_italic",
	"underline": "text_underline",
	"strikethrough": "text_strikethrough",
	"align-left": "text_align_left",
	"align-center": "text_align_center",
	"align-right": "text_align_right",
	// Menus (D-057)
	"new": "document",
	"open": "folder_open",
	"import": "image_add",
	"recent": "clock",
	"save-as": "save_edit",
	"print": "print",
	"storage": "hard_drive", // (as Windows 11's Settings > Storage)
	"image-properties": "image_edit",
	"exit": "dismiss",
	"done": "checkmark", // Polygon on a phone (D-093)
	"history": "history",
	"full-screen": "arrow_maximize",
	"thumbnail": { body: '<path fill-rule="evenodd" d="M3.5 2h5A1.5 1.5 0 0 1 10 3.5v5A1.5 1.5 0 0 1 8.5 10h-5A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2zM3.3 8.3l2.3-2.3a.6.6 0 0 1 .8 0l2.3 2.3-.6.5L6 6.9 3.9 8.8z"/><circle cx="13.5" cy="8" r="1"/>' + lines("M11.5 4.5h3a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3v-3M5.5 16.5l4.8-4.7a1 1 0 0 1 1.4 0l4.8 4.7") },
};

const symbols = Object.entries(ICONS).map(([id, icon]) =>
	`<symbol id="${id}" viewBox="0 0 20 20">${typeof icon === "string" ? fluent(icon) : icon.body}</symbol>`);

const sprite = [
	"<svg xmlns=\"http://www.w3.org/2000/svg\">",
	"<!-- Generated by scripts/gen-just-icons.mjs from Fluent UI System Icons, (c) Microsoft Corporation, MIT License (see THIRD-PARTY-NOTICES.txt), and a few drawings of our own. -->",
	...symbols,
	"</svg>",
	"",
].join("\n");

mkdirSync(new URL(".", `file://${OUT}`), { recursive: true });
writeFileSync(OUT, sprite);

// Icons of the Color set (D-088), as files: their gradients would not work in the sprite.
const COLOR_ICONS = { "megaphone-color": "megaphone_loud_32", "checkmark-color": "checkmark_circle_16", "update-color": "arrow_sync_16" };
for (const [name, icon] of Object.entries(COLOR_ICONS)) {
	copyFileSync(`${SRC}${icon}_color.svg`, OUT.replace("icons.svg", `${name}.svg`));
}
console.log(`app/images/just/icons.svg: ${symbols.length} icons, ${sprite.length} bytes`);
