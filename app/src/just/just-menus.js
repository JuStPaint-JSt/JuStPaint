// @ts-check
/* global MENU_DIVIDER, magnification, main_canvas, selection, show_thumbnail, $canvas_area */
// The Just menu bar (D-036): File, Edit, View of Windows 11 Paint
// (docs/JUST-INVENTORY.md section 2), on the os-gui MenuBar and the same
// actions as the Win98 menus. Stage C: what the engine has today; Rulers,
// Gridlines at any zoom, the toolbar options and the Windows 11 shortcuts
// come in stage D. UI strings are English only until the Just UI is
// localized.
import { are_you_sure, choose_file_to_paste, edit_copy, edit_cut, edit_paste, file_new, file_open, file_print, file_save, file_save_as, image_attributes, set_magnification, show_document_history, toggle_thumbnail, view_bitmap } from "../functions.js";
import { manage_storage } from "../manage-storage.js";
import { shortcut } from "../menus.js";
import { COMING_SOON } from "./just-ui.js";

/** Zoom steps of the zoom in / zoom out buttons and menu items. */
const ZOOM_STEPS = [0.1, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** @param {1 | -1} direction */
function zoom_step(direction) {
	const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
	const next = steps.find((step) => direction > 0 ? step > magnification + 1e-9 : step < magnification - 1e-9);
	if (next) {
		set_magnification(next);
	}
}

/** Zooms so that the whole picture fits the canvas area (as Win98 View > Zoom To Window). */
function zoom_to_fit() {
	const rect = $canvas_area[0].getBoundingClientRect();
	const margin = 40; // leave a margin so that no scroll bars appear
	const fit = Math.min((rect.width - margin) / main_canvas.width, (rect.height - margin) / main_canvas.height);
	set_magnification(Math.max(0.1, Math.min(10, Math.floor(fit * 1000) / 1000)));
}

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
 * @param {object} status_bar the Just status bar's View menu item
 * @param {() => void} status_bar.toggle
 * @param {() => boolean} status_bar.check
 * @returns {OSGUITopLevelMenus}
 */
const make_just_menus = (status_bar) => ({
	"&File": [
		{
			label: "&New",
			...shortcut("Ctrl+Alt+N"), // Ctrl+N opens a browser window (D-032); Windows 11 keys: stage D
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
			label: "&Zoom",
			submenu: [
				{
					label: "Zoom &in",
					action: () => { zoom_step(1); },
				},
				{
					label: "Zoom &out",
					action: () => { zoom_step(-1); },
				},
				{
					label: "&100%",
					action: () => { set_magnification(1); },
				},
				{
					label: "&Fit to window",
					action: () => { zoom_to_fit(); },
				},
			],
		},
		MENU_DIVIDER,
		{
			label: "&Status bar",
			checkbox: status_bar,
		},
		{
			label: "&Full screen",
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

export { ZOOM_STEPS, make_just_menus, zoom_step, zoom_to_fit };
