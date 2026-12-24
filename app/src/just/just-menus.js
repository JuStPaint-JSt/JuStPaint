// @ts-check
/* global MENU_DIVIDER, localize, selection, show_thumbnail */
// The Just menu bar (D-036): File, Edit, View of Windows 11 Paint
// (docs/JUST-INVENTORY.md section 2), on the os-gui MenuBar and the same
// actions as the Win98 menus; the keys are in just.js (D-037).
import { are_you_sure, choose_file_to_paste, crop_to_selection, delete_selection, edit_copy, edit_cut, edit_paste, file_new, file_open, file_print, file_save, file_save_as, image_attributes, image_flip_and_rotate, image_invert_colors, image_stretch_and_skew, invert_selection, select_all, show_document_history, toggle_thumbnail, view_bitmap } from "../functions.js";
import { TAU } from "../helpers.js";
import { flip_horizontal, flip_vertical, rotate } from "../image-manipulation.js";
import { manage_storage } from "../manage-storage.js";
import { shortcut, window_shortcut } from "../menus.js";
import { COMING_SOON } from "./just-ui.js";
import { zoom_step, zoom_to, zoom_to_fit } from "./just-zoom.js";

/**
 * Menus in the user's language (D-068). WHY not localize() alone: where the
 * translation lacks the English access key it adds one, "Plik (&F)", as Windows 98
 * does; here it gets its first letter, "&Plik", as in today's Windows.
 * @param {string} label
 */
const menu_text = (label) => localize(label).replace(/^(.*) \(&.\)$/, "&$1");
/**
 * @template {OSGUIMenuFragment} T
 * @param {T[]} items
 * @returns {T[]}
 */
const in_user_language = (items) => items.map((item) => (typeof item === "object" && "label" in item ? {
	...item,
	label: menu_text(item.label),
	...("submenu" in item ? { submenu: in_user_language(item.submenu) } : {}),
} : item));

/**
 * @param {string} label
 * @param {string} format_id
 * @returns {OSGUIMenuItem}
 */
const save_as_format = (label, format_id) => ({
	label,
	action: () => { file_save_as(undefined, undefined, format_id); },
});

/**
 * @typedef {{ toggle: () => void, check: () => boolean }} ViewCheckbox
 */
/**
 * @param {object} view the Just chrome's View options
 * @param {ViewCheckbox} view.status_bar
 * @param {ViewCheckbox} view.rulers
 * @param {ViewCheckbox} view.gridlines
 * @param {{ get: () => string, set: (mode: string) => void }} view.toolbar "always" or "auto"
 * @returns {OSGUITopLevelMenus}
 */
const english_menus = (view) => ({
	"&File": [
		{
			label: "&New",
			...window_shortcut("Ctrl+N", "Ctrl+Alt+N"), // Ctrl+N opens a browser window in a tab (D-032)
			action: () => { file_new(); },
		},
		{
			label: "&Open",
			...shortcut("Ctrl+O"),
			action: () => { file_open(); },
		},
		{
			label: "&Import to canvas",
			submenu: [
				{
					label: "From a &file",
					action: () => { choose_file_to_paste(); },
				},
			],
		},
		{
			// Disabled with no recent files in Windows 11 Paint too; a browser
			// needs stored file handles for it (docs/JUST-INVENTORY.md).
			label: "&Recent",
			enabled: false,
		},
		MENU_DIVIDER,
		{
			label: "&Save",
			...shortcut("Ctrl+S"),
			action: () => { file_save(); },
		},
		{
			label: "Save &as",
			submenu: [
				save_as_format("&PNG picture", "image/png"),
				save_as_format("&JPEG picture", "image/jpeg"),
				save_as_format("&BMP picture", "image/bmp"),
				save_as_format("&GIF picture", "image/gif"),
				{
					label: "&Other format",
					...shortcut("Ctrl+Shift+S"),
					action: () => { file_save_as(); },
				},
			],
		},
		MENU_DIVIDER,
		{
			label: "&Print",
			submenu: [
				{
					label: "&Print",
					...shortcut("Ctrl+P"),
					action: () => { file_print(); },
				},
				{
					label: "Page set&up",
					action: () => { file_print(); },
				},
				{
					label: "Print pre&view",
					action: () => { file_print(); },
				},
			],
		},
		{
			label: "Manage &storage",
			action: () => { manage_storage(); },
		},
		MENU_DIVIDER,
		{
			label: "Image propert&ies",
			...shortcut("Ctrl+E"),
			action: () => { image_attributes(); },
		},
		MENU_DIVIDER,
		{
			label: "E&xit",
			action: () => {
				// As the Win98 File > Exit: the browser closes only an app window.
				are_you_sure(() => { window.close(); });
			},
		},
	],
	"&Edit": [
		{
			label: "Cu&t",
			...shortcut("Ctrl+X"),
			enabled: () => !!selection,
			action: () => { edit_cut(true); },
		},
		{
			label: "&Copy",
			...shortcut("Ctrl+C"),
			enabled: () => !!selection,
			action: () => { edit_copy(true); },
		},
		{
			label: "&Paste",
			...shortcut("Ctrl+V"),
			action: () => { edit_paste(true); },
		},
		{
			label: "Copy &visible layers",
			// Dummy (D-036): Layers are v3. The menu shows the description on
			// hover; just.js turns it into the "Coming soon!" tooltip.
			description: COMING_SOON,
			action: () => { },
		},
		MENU_DIVIDER,
		{
			label: "&History",
			...shortcut("Ctrl+Shift+Y"),
			action: () => { show_document_history(); },
		},
	],
	"&View": [
		{
			// Order and keys as Windows 11 Paint (`4-view-menu.png`, owner
			// 2026-12-17); its magnifier icon is added in just.js.
			label: "&Zoom",
			submenu: [
				{
					label: "&100%",
					...shortcut("Ctrl+0"),
					action: () => { zoom_to(1); },
				},
				{
					label: "Zoom &in",
					// In a browser tab these switch tabs: no label there (D-032).
					...window_shortcut("Ctrl+PageUp", ""),
					action: () => { zoom_step(1); },
				},
				{
					label: "Zoom &out",
					...window_shortcut("Ctrl+PageDown", ""),
					action: () => { zoom_step(-1); },
				},
				{
					label: "&Fit to window",
					...shortcut("Ctrl+1"),
					action: () => { zoom_to_fit(); },
				},
			],
		},
		{
			label: "&Rulers",
			...shortcut("Ctrl+R"),
			checkbox: view.rulers,
		},
		{
			label: "&Gridlines",
			...shortcut("Ctrl+G"),
			checkbox: view.gridlines,
		},
		{
			label: "&Status bar",
			checkbox: view.status_bar,
		},
		MENU_DIVIDER,
		// A check mark at the active mode, not a radio dot, as Windows 11
		// Paint (D-037 amendment 2026-12-17).
		{
			label: "&Always show toolbar",
			checkbox: {
				toggle: () => { view.toolbar.set("always"); },
				check: () => view.toolbar.get() === "always",
			},
		},
		{
			label: "Automatically &hide toolbar",
			checkbox: {
				toggle: () => { view.toolbar.set("auto"); },
				check: () => view.toolbar.get() === "auto",
			},
		},
		MENU_DIVIDER,
		{
			label: "&Full screen",
			...shortcut("F11"),
			action: () => { view_bitmap(); },
		},
		{
			label: "&Thumbnail",
			checkbox: {
				toggle: () => { toggle_thumbnail(); },
				check: () => show_thumbnail,
			},
		},
	],
});
/** @param {Parameters<typeof english_menus>[0]} view */
const make_just_menus = (view) => Object.fromEntries(Object.entries(english_menus(view)).map(([label, items]) => [menu_text(label), in_user_language(items)]));

/**
 * The canvas's context menu (D-037 D6), as in Windows 11 Paint
 * (`captures/reference/just/context-menu.png`) without its AI items (Remove
 * background, Generative erase). Rotate and Flip as the toolbar's.
 * @returns {OSGUIMenuFragment[]}
 */
const make_canvas_menu = () => in_user_language([
	{
		label: "Cut",
		...shortcut("Ctrl+X"),
		enabled: () => !!selection,
		action: () => { edit_cut(true); },
	},
	{
		label: "Copy",
		...shortcut("Ctrl+C"),
		enabled: () => !!selection,
		action: () => { edit_copy(true); },
	},
	{
		label: "Paste",
		...shortcut("Ctrl+V"),
		action: () => { edit_paste(true); },
	},
	MENU_DIVIDER,
	{
		label: "Copy visible layers",
		description: COMING_SOON, // as in the Edit menu
		action: () => { },
	},
	{
		label: "Crop",
		...shortcut("Ctrl+Shift+X"),
		enabled: () => !!selection,
		action: () => { crop_to_selection(); },
	},
	{
		label: "Select all",
		...shortcut("Ctrl+A"),
		action: () => { select_all(); },
	},
	{
		label: "Invert selection",
		enabled: () => !!selection,
		action: () => { invert_selection(); },
	},
	{
		label: "Delete",
		...shortcut("Delete"),
		enabled: () => !!selection,
		action: () => { delete_selection(); },
	},
	MENU_DIVIDER,
	{
		label: "Rotate",
		submenu: [
			{ label: "Rotate right 90°", action: () => { rotate(TAU / 4); } },
			{ label: "Rotate left 90°", action: () => { rotate(-TAU / 4); } },
			{ label: "Rotate 180°", action: () => { rotate(TAU / 2); } },
			{ label: "Custom rotation", action: () => { image_flip_and_rotate(); } },
		],
	},
	{
		label: "Flip",
		submenu: [
			{ label: "Flip vertical", action: () => { flip_vertical(); } },
			{ label: "Flip horizontal", action: () => { flip_horizontal(); } },
		],
	},
	{
		// Windows 11's Resize and Skew (D8, just-dialogs.js), as the
		// toolbar's button. No Ctrl+W: the browser closes the tab or window.
		label: "Resize",
		action: () => { image_stretch_and_skew(); },
	},
	{
		label: "Invert color",
		...shortcut("Ctrl+Shift+I"),
		action: () => { image_invert_colors(); },
	},
]);

/**
 * The canvas context menu's icons by item label (in English), as Windows 11 Paint's
 * (owner, after Q55; Fluent icons as in the toolbar's flyouts). Rotate 180°
 * and Custom rotation have none there either.
 * @type {Record<string, string>}
 */
const CANVAS_MENU_ICONS = {
	"Cut": "cut",
	"Copy": "copy",
	"Paste": "paste",
	"Copy visible layers": "copy-layers",
	"Crop": "crop",
	"Select all": "select-all",
	"Invert selection": "invert-selection",
	"Delete": "delete",
	"Rotate": "rotate",
	"Rotate right 90°": "rotate",
	"Rotate left 90°": "rotate-left",
	"Rotate 180°": "rotate-180",
	"Custom rotation": "rotate-custom",
	"Flip": "flip",
	"Flip vertical": "flip",
	"Flip horizontal": "flip-horizontal",
	"Resize": "resize",
	"Invert color": "invert-colors",
};

/** The same for File, Edit and View (D-057; `3-file-menu.png`, `4-*-menu.png`). */
const MENU_ICONS = {
	"New": "new",
	"Open": "open",
	"Import to canvas": "import",
	"Recent": "recent",
	"Save": "save",
	"Save as": "save-as",
	"Print": "print",
	"Manage storage": "storage",
	"Image properties": "image-properties",
	"Exit": "exit",
	"Cut": "cut",
	"Copy": "copy",
	"Paste": "paste",
	"Copy visible layers": "copy-layers",
	"History": "history",
	"Zoom": "magnifier",
	"Full screen": "full-screen",
	"Thumbnail": "thumbnail",
};

export { CANVAS_MENU_ICONS, MENU_ICONS, make_canvas_menu, make_just_menus };
