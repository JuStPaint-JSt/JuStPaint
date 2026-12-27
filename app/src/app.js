// @ts-check
// eslint-disable-next-line no-unused-vars
/* global airbrush_size:writable, brush_size:writable, button:writable, ctrl:writable, eraser_size:writable, fill_color:writable, pick_color_slot:writable, history_node_to_cancel_to:writable, my_canvas_height:writable, my_canvas_width:writable, palette:writable, pencil_size:writable, pointer:writable, pointer_active:writable, pointer_buttons:writable, pointer_over_canvas:writable, pointer_previous:writable, pointer_start:writable, pointer_type:writable, pointers:writable, reverse:writable, shift:writable, stroke_color:writable, stroke_size:writable, update_helper_layer_on_pointermove_active:writable */
/* global $colorbox, $toolbox, current_history_node, default_canvas_height, default_canvas_width, enable_fs_access_api, file_name, localize, magnification, main_canvas, main_ctx, return_to_tools, selected_colors, selected_tool, selected_tools, selection, systemHooks, textbox, shift_lock */

import { Handles } from "./Handles.js";
// import { localize } from "./app-localization.js";
import { default_palette } from "./color-data.js";
import { get_color_slots, has_third_color } from "./color-slots.js";
import { image_formats } from "./file-format-data.js";
import { cancel, clear, confirm_overwrite_capability, delete_selection, delete_what_was_cut, deselect, edit_copy, edit_cut, edit_paste, file_new, file_open, file_save, file_save_as, get_canvas_to_copy, get_image_blob, get_uris, image_attributes, image_flip_and_rotate, image_invert_colors, image_stretch_and_skew, open_from_file, paste_image_from_file, paste_image_from_uri, open_flattened_copy, redo, renew_windows, reset_document, resize_canvas_and_save_dimensions, save_as_prompt, select_all, select_tools, set_magnification, show_document_history, show_error_message, show_news, take_back, toggle_grid, tool_painted, undo, update_canvas_rect, update_disable_aa, update_helper_layer, update_magnified_canvas_size, view_bitmap } from "./functions.js";
import { $G, E, TAU, get_file_extension, load_script, make_canvas, to_canvas_coords } from "./helpers.js";
import { is_app_window } from "./menus.js";
import { rotate } from "./image-manipulation.js";
import { get_layers } from "./layers.js";
import { showMessageBox } from "./msgbox.js";
import { localStore } from "./storage.js";
import { first_theme_load, get_ui_family, set_theme, set_ui_family_preparer, use_win98_for_now } from "./theme.js";
import { TOOL_AIRBRUSH, TOOL_BRUSH, TOOL_CURVE, TOOL_ERASER, TOOL_LINE, TOOL_PENCIL, TOOL_POLYGON } from "./tools.js";

// #region Exports

// Q: Why are the exports at the top of the file?
// A: The exports are scattered throughout the file, exactly where they
//    were implicitly being exported before transitioning to ESM.
//    For function declarations at the top level, this means the start of the file.
//    For let/const, this means the line after the declaration.
//    This is a temporary solution to resolve circular dependencies.
//    For instance, $ToolBox uses $left/$right. If $left/$right were exported
//    at the bottom of this file, an error would occur. This is because $ToolBox
//    is instantiated in the middle of this file (but after $left/$right are declared).
// @TODO: Minimize global variables and exports from app.js
window.update_fill_and_stroke_colors_and_lineWidth = update_fill_and_stroke_colors_and_lineWidth;
window.tool_go = tool_go;

// #endregion


// #region System Hooks

/**
 * @param {string} extension
 * @returns {`.${string}`}
 */
const prependDot = (extension) => `.${extension}`;
/**
 * @param {FileFormat} format
 * @returns {string}
 */
const getMimeType = (format) => "mimeType" in format ? format.mimeType : `application/x-${format.formatID}`;

/** Opening and saving files, and the wallpaper. @type {SystemHooks} */
window.systemHooks = {
	// named to be distinct from various platform APIs (showSaveFilePicker, saveAs, electron's showSaveDialog; and saveFile is too ambiguous)
	// could call it saveFileAs maybe but then it'd be weird that you don't pass in the file directly
	showSaveFileDialog: async ({ formats, defaultFileName, defaultFileFormatID, getBlob, savedCallbackUnreliable, dialogTitle }) => {

		// Note: showSaveFilePicker currently doesn't support suggesting a filename,
		// or retrieving which file type was selected in the dialog (you have to get it (guess it) from the file name)
		// In particular, some formats are ambiguous with the file name, e.g. different bit depths of BMP files.
		// So, it's a tradeoff with the benefit of overwriting on Save.
		// https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker
		if (window.showSaveFilePicker && enable_fs_access_api) {
			// We can't get the selected file type, not even from newHandle.getFile()
			// so limit formats shown to a set that can all be used by their unique file extensions
			// OR, show two dialogs, one for the format and then one for the save location.
			const { newFileFormatID } = await save_as_prompt({ dialogTitle, defaultFileName, defaultFileFormatID, formats, promptForName: false });
			const new_format = formats.find((format) => format.formatID === newFileFormatID);
			const blob = await getBlob(new_format && new_format.formatID);
			formats = [new_format];
			let newHandle;
			let newFileName;
			try {
				newHandle = await showSaveFilePicker({
					types: formats.map((format) => {
						return {
							description: format.name,
							accept: {
								[getMimeType(format)]: format.extensions.map(prependDot),
							},
						};
					}),
				});
				newFileName = newHandle.name;
				const newFileExtension = get_file_extension(newFileName);
				const doItAgain = async (message) => {
					const button_value = await showMessageBox({
						message: `${message}\n\n${localize("Try adding %1 to the name. Sorry about this.", `.${new_format.extensions[0]}`)}`,
						iconID: "error",
						buttons: [
							{
								label: localize("Save As"), // or "Retry"
								value: "show-save-as-dialog-again",
								default: true,
							},
							{
								label: localize("Save"), // or "Ignore"
								value: "save-without-extension",
							},
							{
								label: localize("Cancel"), // or "Abort"
								value: "cancel",
							},
						],
					});
					if (button_value === "show-save-as-dialog-again") {
						return systemHooks.showSaveFileDialog({
							formats,
							defaultFileName,
							defaultFileFormatID,
							getBlob,
							savedCallbackUnreliable,
							dialogTitle,
						});
					} else if (button_value === "save-without-extension") {
						// @TODO: DRY
						const writableStream = await newHandle.createWritable();
						await writableStream.write(blob);
						await writableStream.close();
						savedCallbackUnreliable?.({
							newFileName: newFileName,
							newFileFormatID: new_format && new_format.formatID,
							newFileHandle: newHandle,
							newBlob: blob,
						});
					} else {
						// user canceled save
					}
				};
				if (!newFileExtension) {
					// return await doItAgain(`Missing file extension.`);
					return await doItAgain(localize("'%1' doesn't have an extension.", newFileName));
				}
				if (!new_format.extensions.includes(newFileExtension)) {
					// Closest translation: "Paint cannot save to the same filename with a different file type."
					// return await doItAgain(`Wrong file extension for selected file type.`);
					return await doItAgain(localize("File extension '%1' does not match the selected file type %2.", `.${newFileExtension}`, new_format.name));
				}
				const writableStream = await newHandle.createWritable();
				await writableStream.write(blob);
				await writableStream.close();
			} catch (error) {
				if (error.name === "AbortError") {
					// user canceled save
					return;
				}
				// console.warn("Error during showSaveFileDialog (for showSaveFilePicker; now falling back to saveAs)", error);
				// newFileName = (newFileName || file_name || localize("untitled"))
				// 	.replace(/\.(bmp|dib|a?png|gif|jpe?g|jpe|jfif|tiff?|webp|raw)$/i, "") +
				// 	"." + new_format.extensions[0];
				// saveAs(blob, newFileName);
				if (error.message.match(/gesture|activation/)) {
					// show_error_message("Your browser blocked the file from being saved, because you didn't use the mouse or keyboard directly to save. Try looking for a Downloads Blocked icon and say Always Allow, or save again with the keyboard or mouse.", error);
					show_error_message(localize("Sorry, due to browser security measures, you must use the keyboard or mouse directly to save."));
					return;
				}
				show_error_message(localize("Failed to save document."), error);
				return;
			}
			savedCallbackUnreliable?.({
				newFileName: newFileName,
				newFileFormatID: new_format && new_format.formatID,
				newFileHandle: newHandle,
				newBlob: blob,
			});
		} else {

			const { newFileName, newFileFormatID } = await save_as_prompt({ dialogTitle, defaultFileName, defaultFileFormatID, formats });
			const blob = await getBlob(newFileFormatID);
			await load_script("lib/FileSaver.js");
			saveAs(blob, newFileName);
			savedCallbackUnreliable?.({
				newFileName,
				newFileFormatID,
				newFileHandle: null,
				newBlob: blob,
			});
		}
	},
	showOpenFileDialog: async ({ formats }) => {
		if (window.showOpenFilePicker && enable_fs_access_api) {
			const [fileHandle] = await window.showOpenFilePicker({
				types: formats.map((format) => {
					return {
						description: format.name,
						accept: {
							[getMimeType(format)]: format.extensions.map(prependDot),
						},
					};
				}),
			});
			const file = await fileHandle.getFile();
			return { file, fileHandle };
		} else {
			// @TODO: specify mime types?
			return new Promise((resolve) => {
				const $input = /** @type {JQuery<HTMLInputElement>} */($("<input type='file'>")
					// (On a phone: its gallery, not its folders.)
					.attr("accept", window.phone_query.matches && formats === image_formats ? "image/*" : null)
					.on("change", () => {
						resolve({ file: $input[0].files[0] });
						$input.remove();
					})
					.on("cancel", () => { $input.remove(); })
					.appendTo($app)
					.hide()
					.trigger("click")
				);
			});
		}
	},
	writeBlobToHandle: async (save_file_handle, blob) => {
		if (save_file_handle && save_file_handle.createWritable && enable_fs_access_api) {
			const acknowledged = await confirm_overwrite_capability();
			if (!acknowledged) {
				return false;
			}
			try {
				const writableStream = await save_file_handle.createWritable();
				await writableStream.write(blob);
				await writableStream.close();
				return true;
			} catch (error) {
				if (error.name === "AbortError") {
					// user canceled save (this might not be a real error code that can occur here)
					return false;
				}
				if (error.name === "NotAllowedError") {
					// use didn't give permission to save
					// is this too much of a warning?
					show_error_message(localize("Save was interrupted, so your file has not been saved."), error);
					return false;
				}
				if (error.name === "SecurityError") {
					// not in a user gesture ("User activation is required to request permissions.")
					await load_script("lib/FileSaver.js");
					saveAs(blob, file_name);
					return undefined;
				}
			}
		} else {
			await load_script("lib/FileSaver.js");
			saveAs(blob, file_name);
			// hopefully if the page reloads/closes the save dialog/download will persist and succeed?
			return undefined;
		}
	},
	setWallpaperTiled: (canvas) => {
		const wallpaperCanvas = make_canvas(screen.width, screen.height);
		const pattern = wallpaperCanvas.ctx.createPattern(canvas, "repeat");
		wallpaperCanvas.ctx.fillStyle = pattern;
		wallpaperCanvas.ctx.fillRect(0, 0, wallpaperCanvas.width, wallpaperCanvas.height);

		systemHooks.setWallpaperCentered(wallpaperCanvas);
	},
	setWallpaperCentered: (canvas) => {
		systemHooks.showSaveFileDialog({
			dialogTitle: localize("Save As"),
			defaultFileName: `${file_name.replace(/\.(bmp|dib|a?png|gif|jpe?g|jpe|jfif|tiff?|webp|raw|paint)$/i, "")} wallpaper.png`,
			defaultFileFormatID: "image/png",
			formats: image_formats,
			getBlob: (new_file_type) => get_image_blob(canvas, new_file_type),
		});
	},
};

// #endregion

// #region URL Params
const update_from_url_params = () => {
	// dev helper to open Project News window to preview news write-up
	// I'm naming this "force-open-project-news" and not simply "project-news"
	// because I'm not handling closing the window, and I don't want it to sound
	// super friendly.
	// I did go on a tangent of making it a proper UI navigation URL hash,
	// and binding the window state to the URL state (bidirectionally),
	// but I'm not sure how it should work with the back button.
	// It's probably nice on mobile for the back button to close windows,
	// but I'd want it to be consistent between all the windows of the app.
	if (location.hash.match(/force-open-project-news/i)) {
		if (!$(".news-window:visible").length) {
			show_news();
		}
	}
};
update_from_url_params();
$G.on("hashchange popstate change-url-params", update_from_url_params);

// #endregion

// #region App UI

const $app = $(E("div")).addClass("jspaint").appendTo("body");
window.$app = $app;

const $V = $(E("div")).addClass("vertical").appendTo($app);
const $H = $(E("div")).addClass("horizontal").appendTo($V);

const $canvas_area = $(E("div")).addClass("canvas-area inset-deep").appendTo($H);
window.$canvas_area = $canvas_area;

const $canvas = $(main_canvas).appendTo($canvas_area);
window.$canvas = $canvas;
$canvas.css("touch-action", "none");
window.canvas_bounding_client_rect = main_canvas.getBoundingClientRect(); // cached for performance, updated later
const canvas_handles = new Handles({
	$handles_container: $canvas_area,
	get_rect: () => ({ x: 0, y: 0, width: main_canvas.width, height: main_canvas.height }),
	// The Just UI resizes on all sides (D-037 f); Win98: right and bottom.
	set_rect: (rect) => {
		const chrome = active_chrome();
		if (chrome?.resize_canvas) {
			chrome.resize_canvas(rect);
		} else {
			resize_canvas_and_save_dimensions(rect.width, rect.height);
		}
	},
	size_only: () => !active_chrome()?.resize_canvas,
	// The left/top handles keep the right/bottom edge.
	constrain_rect: (rect, x_axis, y_axis) => ({
		...rect,
		x: x_axis === -1 ? main_canvas.width - rect.width : 0,
		y: y_axis === -1 ? main_canvas.height - rect.height : 0,
	}),
	on_drag: (rect) => active_chrome()?.show_canvas_resize?.(rect),
	outset: 4,
});
window.canvas_handles = canvas_handles;

const $top = $(E("div")).addClass("component-area top").prependTo($V);
window.$top = $top;
const $bottom = $(E("div")).addClass("component-area bottom").appendTo($V);
window.$bottom = $bottom;
const $left = $(E("div")).addClass("component-area left").prependTo($H);
window.$left = $left;
const $right = $(E("div")).addClass("component-area right").appendTo($H);
window.$right = $right;


// #endregion
// (arguably still App UI stuff below, but it becomes a fuzzy line later on)

// #region Chrome (D-036)

// The engine writes the pointer position and the selection size into these
// two fields; each UI family shows them in its own status bar.
const $status_position = $(E("div")).addClass("status-coordinates status-field inset-shallow");
window.$status_position = $status_position;
const $status_size = $(E("div")).addClass("status-coordinates status-field inset-shallow");
window.$status_size = $status_size;

/** @type {{ win98?: UIChrome, just?: UIChrome }} */
const chromes = {};
/** The chrome of the UI family in use, once built. */
const active_chrome = () => chromes[get_ui_family()];
/** @type {typeof import("./win98-chrome.js").build_win98_chrome | undefined} */
let build_win98_chrome;
/**
 * Imports the code of a UI family. (The Just chrome is built hidden right
 * away; the Win98 one shows as it is built, so only show_ui_family does it.)
 * WHY first_theme_load: without its stylesheet everything has the wrong size
 * (Just would open the picture at 10 %).
 */
const chrome_loaders = {
	just: async () => {
		const [{ build_just_chrome }] = await Promise.all([import("./just/just.js"), first_theme_load]);
		chromes.just = build_just_chrome({ $V, $status_position, $status_size });
	},
	win98: async () => {
		[{ build_win98_chrome }] = await Promise.all([import("./win98-chrome.js"), first_theme_load]);
	},
};
/** @type {{ win98?: Promise<void>, just?: Promise<void> }} */
const chrome_loads = {};
/** @param {"win98" | "just"} family */
const load_chrome = (family) => {
	chrome_loads[family] ??= chrome_loaders[family]().catch((error) => {
		chrome_loads[family] = undefined; // a later try may work
		throw error;
	});
	return chrome_loads[family];
};
/** Whether the autosave has the layers of the drawing that goes to the Win98 UI, which has none (D-095). */
let layers_are_kept = true;
// A theme change shows the new family only once its code is there (theme.js).
set_ui_family_preparer(async (family) => {
	await load_chrome(family);
	if (family !== "win98" || !get_layers()) {
		return;
	}
	layers_are_kept = await (await import("./sessions.js")).keep_drawing();
	if (!layers_are_kept) { // (a full disk, or the site may store nothing)
		const answer = await showMessageBox({
			message: localize("The drawing with its layers could not be stored. The classic interface has no layers: if you go on, only a copy with all of them in one picture is left."),
			buttons: [
				{ label: localize("Continue"), value: "continue" },
				{ label: localize("Cancel"), value: "cancel", default: true },
			],
		});
		if (answer !== "continue") {
			set_theme(document.getElementById("theme-link").getAttribute("href").split("/").pop()); // (the one still shown)
		}
	}
});
/**
 * Shows the chrome of a UI family (D-031), loading and building it on first
 * use; the other family's chrome stays built, but hidden.
 * WHY lazy: building the Win98 chrome takes ~24 ms of a ~266 ms start
 * (measured for D-036), and neither family needs the other's code (D-048).
 * @param {"win98" | "just"} family
 */
function show_ui_family(family) {
	if (family === "win98" && build_win98_chrome) {
		chromes.win98 ??= build_win98_chrome({ $V, $status_position, $status_size, prevent_selection });
	}
	if (!chromes[family]) {
		load_chrome(family).then(() => {
			// The family may have changed again while the module was loading.
			if (get_ui_family() === family) {
				show_ui_family(family);
			}
		}, (error) => {
			show_error_message(family === "just" ? localize("Failed to load the Just interface. Using the classic one for now.") : localize("Failed to load the interface."), error);
			document.documentElement.dataset.uiReady = "";
			// WHY: without any chrome there would be no menu to choose another
			// theme. Fall back to the Win98 UI for this session (the saved
			// choice stays, so a later start tries the Just UI again).
			if (family === "just" && get_ui_family() === "just") {
				use_win98_for_now();
			}
		});
		return;
	}
	for (const [name, chrome] of Object.entries(chromes)) {
		chrome.set_active(name === family);
	}
	document.documentElement.dataset.uiReady = ""; // (layout.css)
	// The menu bar and the tool box moved the canvas: the pointer's place on
	// the picture is counted from its cached position.
	update_canvas_rect();
	// The canvas handles: which of them resize depends on the family.
	$canvas_area.trigger("update");
}
show_ui_family(get_ui_family());
$G.on("ui-family-change", (_event, family) => {
	show_ui_family(family);
	renew_windows();
	if (family === "win98" && get_layers()) {
		open_flattened_copy(layers_are_kept);
	}
});

// #endregion

$G.on("resize", (_event, { zoomed } = {}) => { // for browser zoom, and in-app zoom of the canvas
	if (!zoomed) { // (set_magnification() did it)
		update_canvas_rect();
	}
	update_disable_aa();
});
$canvas_area.on("scroll", () => {
	update_canvas_rect();
});
$canvas_area.on("resize", () => {
	update_magnified_canvas_size();
});

// Despite overflow:hidden on html and body,
// focusing elements that are partially offscreen can still scroll the page.
// For example, with Edit Colors dialog partially offscreen, navigating the color grid.
// We need to prevent (reset) scroll on focus, and also avoid scrollIntoView().
// Listening for scroll here is mainly in case a case is forgotten, like scrollIntoView,
// in which case it will flash sometimes but at least not end up with part of
// the application scrolled off the screen with no scrollbar to get it back.
$G.on("scroll focusin", () => {
	window.scrollTo(0, 0);
});

// #region Drag and Drop

// jQuery's multiple event handling is not that useful in the first place, but when adding type info... it's downright ugly.
$("body").on("dragover dragenter", (/** @type {JQuery.DragOverEvent | JQuery.DragEnterEvent} */event) => {
	const dt = event.originalEvent.dataTransfer;
	const has_files = dt && Array.from(dt.types).includes("Files");
	if (has_files) {
		event.preventDefault();
	}
}).on("drop", async (event) => {
	if (event.isDefaultPrevented()) {
		return;
	}
	const dt = event.originalEvent.dataTransfer;
	const has_files = dt && Array.from(dt.types).includes("Files");
	if (has_files) {
		event.preventDefault();
		// @TODO: sort files/items in priority of image, theme, palette
		// and then try loading them in series, with async await to avoid race conditions?
		// or maybe support opening multiple documents in tabs
		if (window.FileSystemHandle) {
			for (const item of dt.items) {
				// kind will be "file" for file/directory entries.
				if (item.kind === "file") {
					let handle;
					try {
						// Experimental API, not supported on Firefox as of 2024-02-17
						if ("getAsFileSystemHandle" in item) {
							// @ts-ignore
							handle = await item.getAsFileSystemHandle();
						}
					} catch (error) {
						// I'm not sure when this happens.
						// should this use "An invalid file handle was associated with %1." message?
						show_error_message(localize("File not found."), error);
						return;
					}
					if (!handle || handle.kind === "file") {
						let file;
						try {
							// instanceof is for the type checker; it should be guaranteed since kind is "file"
							if (handle && handle instanceof FileSystemFileHandle) {
								file = await handle.getFile();
							} else {
								file = item.getAsFile();
							}
						} catch (error) {
							// NotFoundError can happen when the file was moved or deleted,
							// then dragged and dropped via the browser's downloads bar, or some other outdated file listing.
							show_error_message(localize("File not found."), error);
							return;
						}
						open_from_file(file, handle);
						return; // only one file
					}
					// else if (handle.kind === "directory") {}
				}
			}
		} else if (dt.files?.length) {
			open_from_file(dt.files[0]);
		}
	}
});

// #endregion

// #region Keyboard Shortcuts
/**
 * Whether a key pressed at `target` is for a window, not for the picture:
 * the focus is in a window other than a tool window, or the Just Settings
 * page or a native modal dialog is open (their focus may be elsewhere, e.g.
 * on the gear button after a click).
 * @param {HTMLElement} target
 */
const keys_belong_to_a_window = (target) => Boolean(
	target.closest?.(".window:not(.tool-window)") ||
	document.querySelector(".just-settings:not([hidden]), dialog[open]")
);
$G.on("keydown", (e) => {
	// typecast to HTMLElement because e.target is incorrectly given as Window, due to $G wrapping window
	const target = /** @type {HTMLElement} */ (/** @type {unknown} */ (e.target));

	if (e.isDefaultPrevented()) {
		return;
	}
	if (e.key === "Escape") { // Note: Escape handled below too! (after input/textarea return condition)
		// (Not in the Just UI: Escape takes the text back there, see below. Nor an Escape that ends what an input method is composing.)
		if (textbox && textbox.$editor.is(target) && get_ui_family() === "win98") {
			deselect();
		}
	}
	// WHY (D-039, owner's bug 2026-12-20): the app's keys act on the picture
	// and the tools. In a text field they type; in a window (a dialog, About,
	// History, Manage Storage, a message box) or the Just Settings page they
	// belong to it, as in Windows Paint - upstream let Ctrl+Z, Delete, "+"
	// and the rest act on the picture behind. Tool windows (Tool Box, Color
	// Box, Fonts, Thumbnail) are part of painting: the keys still work there.
	const in_text_field =
		e.target instanceof HTMLInputElement ||
		e.target instanceof HTMLTextAreaElement ||
		e.target instanceof HTMLSelectElement ||
		target.isContentEditable;
	// A text box is open and the focus went elsewhere (a scroll bar, the gray area, Settings and back):
	// the next letter goes on with the text. WHY: in the Just UI it would pick a tool, which ends the text.
	if (textbox && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !in_text_field &&
		!keys_belong_to_a_window(target) && !target.closest?.(`.menus, .menu-popup, .just-flyout, .window${e.key === " " ? ", button:focus-visible" : ""}`)) {
		textbox.$editor[0].focus({ preventScroll: true });
		return;
	}
	const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
	const letter = e.key.toUpperCase();
	// In a text that is open on the picture some of the app's keys work, as in Windows 11 Paint (D-097).
	const for_the_app = textbox?.$editor[0].contains(target) && get_ui_family() === "just" && !e.originalEvent.isComposing &&
		(/^(ESCAPE|F11|F12)$/.test(letter) || (ctrl && /^[SNOWG]$/.test(letter)));
	if ((in_text_field && !for_the_app) || keys_belong_to_a_window(target)) {
		// The keys stay away from the browser too, as when the app handled
		// them: Ctrl+"+"/"-" would zoom the whole page, Ctrl+O and Ctrl+S open
		// the browser's file dialogs, Ctrl+R reload in a tab, Ctrl+E and Ctrl+L
		// focus the address bar. WHY (D-032): in the installed app window no
		// key is reserved, so Ctrl+N, Ctrl+R, Ctrl+T or Ctrl+W would even open
		// a window, reload (losing typed text) or close the app. Only the keys
		// that edit text (in a field) or copy it (About, History...) stay
		// native, and Print, which the app leaves to the browser everywhere.
		const native_keys = in_text_field ? ["A", "C", "V", "X", "Z", "Y", "P"] : ["C", "P"];
		if (!is_app_window()) {
			// In a tab Ctrl+N, Ctrl+T and Ctrl+W are the browser's (reserved).
			native_keys.push("N", "T", "W");
		}
		if (ctrl && (e.key.length === 1 || e.key === "PageUp" || e.key === "PageDown") && !native_keys.includes(letter)) {
			e.preventDefault();
		}
		// F1 would open the browser's help (another site). F11 and F12 are
		// View Bitmap and Save As in the Just family; in the Win98 family F11
		// stays the browser's full screen (D-032).
		if (e.key === "F1" || (get_ui_family() === "just" && (e.key === "F11" || e.key === "F12"))) {
			e.preventDefault();
		}
		return;
	}
	if (e.key === "Enter" && target.closest?.("button")) {
		return; // (it presses the button, which may need the selection or the open shape)
	}
	if (
		// Ctrl+Shift+Y for history window,
		// chosen because it's related to the undo/redo shortcuts
		// and it looks like a branching symbol.
		(e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey &&
		e.key.toUpperCase() === "Y"
	) {
		show_document_history();
		e.preventDefault();
		return;
	}
	// Keys of the active UI family's own (D-031), e.g. the Windows 11 zoom keys.
	if (active_chrome()?.handle_key?.(e.originalEvent)) {
		e.preventDefault();
		return;
	}

	// @TODO: preventDefault in all cases where the event is handled
	// also, ideally check that modifiers *aren't* pressed
	// probably best to use a library at this point!

	if (selection) {
		const nudge_selection = (delta_x, delta_y) => { selection.nudge(delta_x, delta_y); };
		switch (e.key) {
			case "ArrowLeft":
				nudge_selection(-1, 0);
				e.preventDefault();
				break;
			case "ArrowRight":
				nudge_selection(+1, 0);
				e.preventDefault();
				break;
			case "ArrowDown":
				nudge_selection(0, +1);
				e.preventDefault();
				break;
			case "ArrowUp":
				nudge_selection(0, -1);
				e.preventDefault();
				break;
		}
	}

	if (e.key === "Escape") { // Note: Escape handled above too!
		if (get_ui_family() === "just" && (selection || textbox) && !pointer_active) {
			if (!target.closest?.(".window")) { // (it closes the Thumbnail)
				take_back();
			}
		} else if (selection) {
			deselect();
		} else {
			cancel();
		}
	} else if (e.key === "Enter") {
		if (selection) {
			deselect();
		}
	} else if (e.key === "F1") {
		// WHY: F1 opened Help Topics (removed, D-025). It stays swallowed, as
		// upstream did, so the browser does not open its own help page instead.
		e.preventDefault();
	} else if (e.key === "F4") {
		redo();
	} else if (e.key === "Delete" || e.key === "Backspace") {
		// alt+backspace: undo
		// shift+delete: cut
		// delete/backspace: delete selection
		if (e.key === "Delete" && e.shiftKey) {
			if (!ctrl || get_ui_family() === "win98") { // (Ctrl+Shift+Delete is a layer's)
				edit_cut();
			}
		} else if (e.key === "Backspace" && e.altKey) {
			undo();
		} else {
			delete_selection();
		}
		e.preventDefault();
	} else if (e.key === "Insert") {
		// ctrl+insert: copy
		// shift+insert: paste
		if (e.ctrlKey) {
			edit_copy();
			e.preventDefault();
		} else if (e.shiftKey) {
			edit_paste();
			e.preventDefault();
		}
	} else if (
		e.code === "NumpadAdd" ||
		e.code === "NumpadSubtract" ||
		// normal + and - keys
		e.key === "+" ||
		e.key === "-" ||
		e.key === "="
	) {
		const plus = e.code === "NumpadAdd" || e.key === "+" || e.key === "=";
		const minus = e.code === "NumpadSubtract" || e.key === "-";
		const delta = Number(plus) - Number(minus); // const delta = +plus++ -minus--; // Δ = ±±±±

		// WHY (D-037, owner after Q56-Q60): upstream's caps (500 px, the
		// pencil 50), past the Size slider's 248 px; in the Just family the
		// pencil goes to 500 too, as its slider reaches past 50. Never the
		// wrong way from over a cap (a size from the other family).
		const just = get_ui_family() === "just";
		const lowest = just ? selected_tool.lowest_size ?? 1 : 1;
		/** @param {number} size @param {number} max */
		const step = (size, max) => Math.max(lowest, Math.min(size + delta, Math.max(just ? 500 : max, size)));
		if (selection) {
			selection.scale(2 ** delta);
		} else {
			if (selected_tool.id === TOOL_BRUSH) {
				brush_size = step(brush_size, 500);
			} else if (selected_tool.id === TOOL_ERASER) {
				eraser_size = step(eraser_size, 500);
			} else if (selected_tool.id === TOOL_AIRBRUSH) {
				airbrush_size = step(airbrush_size, 500);
			} else if (selected_tool.id === TOOL_PENCIL) {
				pencil_size = step(pencil_size, 50);
			} else if (
				selected_tool.shape ||
				selected_tool.id === TOOL_CURVE ||
				selected_tool.id === TOOL_POLYGON
			) {
				stroke_size = step(stroke_size, 500);
			}

			$G.trigger("option-changed");
			if (button !== undefined && pointer) { // pointer may only be needed for tests
				selected_tools.forEach((selected_tool) => {
					tool_go(selected_tool);
				});
			}
			update_helper_layer();
		}
		e.preventDefault();
		return;
	} else if (e.ctrlKey || e.metaKey) {
		if (textbox) {
			switch (e.key.toUpperCase()) {
				case "A":
				case "Z":
				case "Y":
				case "I":
				case "B":
				case "U":
					// Don't prevent the default. Allow text editing commands.
					return;
			}
		}
		// Ctrl+PageDown: zoom to 400%
		// Ctrl+PageUp: zoom to 100%
		// In Chrome and Firefox, these switch to the next/previous tab,
		// but it's allowed to be overridden in fullscreen in Chrome.
		// WHY the family check: Just handles its zoom keys above; while its
		// module is still loading they must not jump to the Win98 sizes.
		const win98_keys = get_ui_family() === "win98";
		if (win98_keys && e.key === "PageDown") {
			set_magnification(4);
			e.preventDefault();
			return;
		} else if (win98_keys && e.key === "PageUp") {
			set_magnification(1);
			e.preventDefault();
			return;
		}
		switch (e.key.toUpperCase()) {
			case ",": // "<" without Shift
			case "<":
			case "[":
			case "{":
				rotate(-TAU / 4);
				break;
			case ".": // ">" without Shift
			case ">":
			case "]":
			case "}":
				rotate(+TAU / 4);
				break;
			case "Z":
				if (e.shiftKey) {
					redo();
				} else {
					undo();
				}
				break;
			case "Y":
				// Ctrl+Shift+Y handled above
				redo();
				break;
			case "G":
				// WHY: Ctrl+Shift+G was Render History As GIF (removed, R07);
				// it stays a no-op (still swallowed) instead of toggling the grid.
				if (!e.shiftKey) {
					toggle_grid();
				}
				break;
			case "F":
				// @ts-ignore (repeat doesn't exist on jQuery.Event, I guess, but this is fine)
				if (!e.repeat && !e.originalEvent?.repeat) {
					view_bitmap();
				}
				break;
			case "O":
				file_open();
				break;
			case "S":
				if (e.shiftKey) {
					file_save_as();
				} else {
					file_save();
				}
				break;
			case "A":
				select_all();
				break;
			case "I":
				image_invert_colors();
				break;
			case "E":
				image_attributes();
				break;

			// These shortcuts are mostly reserved by browsers,
			// but they are allowed in Electron.
			// The shortcuts are hidden in the menus (or changed) when not in Electron,
			// to prevent accidental closing/refreshing.
			// I'm supporting Alt+<shortcut> here (implicitly) as a workaround (and showing this in the menus in some cases).
			// Also, note that Chrome allows some shortcuts to be overridden in fullscreen (but showing/hiding the shortcuts would be confusing).
			case "N":
				if (e.shiftKey) {
					clear();
				} else {
					file_new();
				}
				break;
			// View > Tool Box / Color Box exist only in the Win98 UI (D-031).
			case "T":
				if (get_ui_family() === "win98") {
					$toolbox.toggle();
				}
				break;
			case "L": // allowed to override in Firefox
				if (get_ui_family() === "win98") {
					$colorbox.toggle();
				}
				break;
			case "R":
				image_flip_and_rotate();
				break;
			case "W":
				image_stretch_and_skew();
				break;

			default:
				return; // don't preventDefault
		}
		e.preventDefault();
		// put nothing below! note return above
	}
});
// #endregion

// #region Alt+Mousewheel and Ctrl+Mousewheel Zooming (and also some dev helper that I haven't used in years)
let alt_zooming = false;
addEventListener("keyup", (e) => {
	if (e.key === "Alt" && alt_zooming) {
		e.preventDefault(); // prevent menu bar from activating in Firefox from zooming
	}
	if (!e.altKey) {
		alt_zooming = false;
	}
});
// $G.on("wheel", (e) => {
addEventListener("wheel", (e) => {
	// WHY Ctrl too (D-032): Windows 98 Paint had no Ctrl+wheel zoom, but without
	// it the browser zooms the whole page, menus included. Touchpad pinch also
	// arrives as Ctrl+wheel (small, fractional deltaY), so it zooms smoothly here.
	// preventDefault() needs this listener to be non-passive (see below).
	if (e.altKey || e.ctrlKey) {
		e.preventDefault();
		alt_zooming = e.altKey;
		const chrome = active_chrome();
		if (chrome?.zoom_by_wheel) {
			if (!keys_belong_to_a_window(/** @type {HTMLElement} */ (e.target))) { // (nor the picture behind one)
				chrome.zoom_by_wheel(e);
			}
			return;
		}
		let new_magnification = magnification;
		const factor = 1 + Math.min(0.5, Math.abs(e.deltaY) / 100);
		if (e.deltaY < 0) {
			new_magnification *= factor;
		} else {
			new_magnification /= factor;
		}
		new_magnification = Math.max(0.5, Math.min(new_magnification, 80));
		set_magnification(new_magnification, to_canvas_coords(e));
	}
}, { passive: false });
// #endregion

// #region Clipboard Handling
$G.on("cut copy paste", (e) => {
	if (e.isDefaultPrevented()) {
		return;
	}
	if (
		document.activeElement instanceof HTMLInputElement ||
		document.activeElement instanceof HTMLTextAreaElement ||
		(document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) ||
		!window.getSelection().isCollapsed
	) {
		// Don't prevent cutting/copying/pasting within inputs or textareas, or if there's a selection
		return;
	}

	e.preventDefault();
	// @ts-ignore
	const cd = e.originalEvent.clipboardData;
	if (!cd) { return; }

	if (e.type === "copy" || e.type === "cut") {
		const canvas = get_canvas_to_copy();
		if (canvas && (selection || !keys_belong_to_a_window(/** @type {HTMLElement} */ (/** @type {unknown} */ (e.target))))) {
			const do_sync_clipboard_copy_or_cut = () => {
				// works only for pasting within a jspaint instance
				const data_url = canvas.toDataURL();
				cd.setData("text/x-data-uri; type=image/png", data_url);
				cd.setData("text/uri-list", data_url);
				cd.setData("URL", data_url);
				if (e.type === "cut") {
					delete_what_was_cut();
				}
			};
			if (!navigator.clipboard || !navigator.clipboard.write) {
				return do_sync_clipboard_copy_or_cut();
			}
			try {
				if (e.type === "cut") {
					edit_cut();
				} else {
					edit_copy();
				}
			} catch (_error) {
				do_sync_clipboard_copy_or_cut();
			}
		}
	} else if (e.type === "paste") {
		// WHY: get_uris() no longer accepts web addresses (Load From URL removed),
		// so a clipboard with a web URL as text AND the image itself (some apps
		// put both) must fall back to the image instead of showing an error.
		// getAsFile() only works during the event, so the file is taken now.
		const image_item = [...cd.items].find((item) => item.type.match(/^image\//));
		const image_file = image_item?.getAsFile();
		for (const item of cd.items) {
			if (item.type.match(/^text\/(?:x-data-uri|uri-list|plain)|URL$/)) {
				item.getAsString((text) => {
					const uris = get_uris(text);
					if (uris.length > 0) {
						paste_image_from_uri(uris[0]);
					} else if (image_file) {
						paste_image_from_file(image_file);
					} else {
						show_error_message(localize("The information on the Clipboard can't be inserted into Paint."));
					}
				});
				break;
			} else if (item.type.match(/^image\//)) {
				paste_image_from_file(item.getAsFile());
				break;
			}
		}
	}
});
// #endregion

// #region Initialization
// This sort of thing should really be at the END of the file.

// this is synchronous for now, but @TODO: handle possibility of loading a document before callback
// when switching to asynchronous storage, e.g. with localforage
localStore.get({
	width: default_canvas_width,
	height: default_canvas_height,
}, (err, stored_values) => {
	if (err) { return; }
	my_canvas_width = Number(stored_values.width);
	my_canvas_height = Number(stored_values.height);
});
reset_document();
// #endregion

// #region Palette Updating From Theme

// WHY kept without the Winter palette (R09): upstream resets the palette to
// the default on every theme load; keeping it keeps that behavior unchanged.
// WHY not on a system light/dark switch (D-032): the "System" theme changes
// the stylesheet on its own; that must not throw away an edited or
// black-and-white palette, so theme.js marks that load as from_system.
$G.on("theme-load", (_event, info) => {
	if (info?.from_system) {
		return;
	}
	palette = default_palette;
	$G.triggerHandler("palette-changed");
});
// #endregion

function update_fill_and_stroke_colors_and_lineWidth(selected_tool, right_button = reverse) {
	main_ctx.lineWidth = stroke_size;

	// (A shape without an outline is filled with the main color, as in MS Paint 98. In the Just UI the
	// fill always has the other one, as in Windows 11 Paint: D-080.)
	const reverse_because_fill_only = !!(selected_tool.$options && selected_tool.$options.fill && !selected_tool.$options.stroke) && get_ui_family() !== "just";
	// WHY not `reverse` alone: it is undefined until the first click, which upstream takes for
	// the right button (the brush under the pointer has its color). Only the Win98 UI keeps that.
	const is_right = right_button ?? has_third_color();
	const { main, other } = get_color_slots(is_right !== reverse_because_fill_only);
	const third = ctrl && has_third_color();
	/** @type {ColorSelectionSlot} */
	const color_k = (third && selected_colors.ternary && pointer_active) ? "ternary" : main;
	main_ctx.fillStyle = fill_color =
		main_ctx.strokeStyle = stroke_color =
			selected_colors[color_k];

	/** @type {ColorSelectionSlot} */
	let fill_color_k = third ? "ternary" : main;
	/** @type {ColorSelectionSlot} */
	let stroke_color_k = fill_color_k;

	if (selected_tool.shape || selected_tool.shape_colors) {
		if (!selected_tool.stroke_only) {
			fill_color_k = other;
			stroke_color_k = main;
		}
		main_ctx.fillStyle = fill_color = selected_colors[fill_color_k];
		main_ctx.strokeStyle = stroke_color = selected_colors[stroke_color_k];
	}
	pick_color_slot = fill_color_k;
}

// #region Primary Canvas Interaction
function tool_go(selected_tool, event_name) {
	update_fill_and_stroke_colors_and_lineWidth(selected_tool);

	if (selected_tool[event_name]) {
		selected_tool[event_name](main_ctx, pointer.x, pointer.y);
	}
	if (selected_tool.paint) {
		selected_tool.paint(main_ctx, pointer.x, pointer.y);
		tool_painted(selected_tool);
	}
}
/** The straight line the Pencil draws with Shift: where it began, and its direction once that is clear. @type {{ x: number, y: number, way: [number, number] | null } | null} */
let straight = null;
/**
 * As in Windows 11 Paint (D-097): level, upright or at 45 degrees, whichever is nearest to the first few pixels. It stays that way.
 * @param {boolean} is_straight Shift is held
 */
function go_straight(is_straight) {
	if (!is_straight) {
		straight = null;
		return;
	}
	straight ??= { x: pointer_previous.x, y: pointer_previous.y, way: null };
	const [dx, dy] = [pointer.x - straight.x, pointer.y - straight.y];
	if (!straight.way && Math.hypot(dx, dy) * magnification >= 4) {
		const angle = Math.round(Math.atan2(dy, dx) / (TAU / 8)) * (TAU / 8);
		straight.way = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))];
	}
	const [x, y] = straight.way ?? [0, 0];
	// (Slanting: as far as both go. In the other direction it goes back over itself.)
	const length = x && y ? Math.sign(dx * x) * Math.min(Math.abs(dx), Math.abs(dy)) : dx * x + dy * y;
	pointer = { x: straight.x + x * length, y: straight.y + y * length };
}
function canvas_pointer_move(e) {
	// WHY: a palm beside a pen, or a finger on the toolbar, would draw a line to itself. (Not by the id
	// alone: Firefox gives some pens a new one all the time, see "pointerup pointercancel".)
	const [drawing] = pointers;
	if (pointers.length === 1 && e.pointerType && (e.pointerType !== drawing.pointerType || (e.pointerType === "touch" && e.pointerId !== drawing.pointerId))) {
		return;
	}
	ctrl = e.ctrlKey;
	shift = e.shiftKey || shift_lock;
	pointer = to_canvas_coords(e);

	// Quick Undo (for mouse/pen)
	// (Note: pointermove also occurs when the set of buttons pressed changes,
	// except when another event would fire like pointerdown)
	if (pointers.length && e.button != -1) {
		// compare buttons other than middle mouse button by using bitwise OR to make that bit of the number the same
		const MMB = 4;
		if (e.pointerType != pointer_type || (e.buttons | MMB) != (pointer_buttons | MMB)) {
			cancel();
			pointer_active = false; // NOTE: pointer_active used in cancel()
			return;
		}
	}

	if (selected_tool.id === TOOL_PENCIL && get_ui_family() === "just") {
		go_straight(e.shiftKey);
	} else if (shift) {
		// TODO: snap to 45 degrees for the Polygon tool
		// TODO: manipulating the pointer object directly is a bit of a hack
		if (
			selected_tool.id === TOOL_LINE ||
			selected_tool.id === TOOL_CURVE
		) {
			// snap to eight directions
			const dist = Math.sqrt(
				(pointer.y - pointer_start.y) * (pointer.y - pointer_start.y) +
				(pointer.x - pointer_start.x) * (pointer.x - pointer_start.x)
			);
			const eighth_turn = TAU / 8;
			const angle_0_to_8 = Math.atan2(pointer.y - pointer_start.y, pointer.x - pointer_start.x) / eighth_turn;
			const angle = Math.round(angle_0_to_8) * eighth_turn;
			pointer.x = Math.round(pointer_start.x + Math.cos(angle) * dist);
			pointer.y = Math.round(pointer_start.y + Math.sin(angle) * dist);
		} else if (selected_tool.shape) {
			// snap to four diagonals
			const w = Math.abs(pointer.x - pointer_start.x);
			const h = Math.abs(pointer.y - pointer_start.y);
			if (w < h) {
				if (pointer.y > pointer_start.y) {
					pointer.y = pointer_start.y + w;
				} else {
					pointer.y = pointer_start.y - w;
				}
			} else {
				if (pointer.x > pointer_start.x) {
					pointer.x = pointer_start.x + h;
				} else {
					pointer.x = pointer_start.x - h;
				}
			}
		}
	}
	selected_tools.forEach((selected_tool) => {
		tool_go(selected_tool);
	});
	pointer_previous = pointer;
}
$canvas.on("pointermove", (e) => {
	pointer = to_canvas_coords(e);
	$status_position.text(`${pointer.x},${pointer.y}`);
});
$canvas.on("pointerenter", (e) => {
	pointer_over_canvas = true;

	update_helper_layer(e);

	if (!update_helper_layer_on_pointermove_active) {
		$G.on("pointermove", update_helper_layer);
		update_helper_layer_on_pointermove_active = true;
	}
});
$canvas.on("pointerleave", (e) => {
	pointer_over_canvas = false;

	$status_position.text("");

	update_helper_layer(e);

	if (!pointer_active && update_helper_layer_on_pointermove_active) {
		$G.off("pointermove", update_helper_layer);
		update_helper_layer_on_pointermove_active = false;
	}
});
// #endregion

// #region Panning and Zooming
let last_zoom_pointer_distance;
let pan_last_pos;
// let pan_start_magnification; // for panning and zooming in the same gesture (...was this ever used?)
let first_pointer_time;
const discard_quick_undo_period = 500; // milliseconds in which to treat gesture as just a pan/zoom if you use two fingers, rather than treating it as a brush stroke you might care about
function average_points(points) {
	const average = { x: 0, y: 0 };
	for (const pointer of points) {
		average.x += pointer.x;
		average.y += pointer.y;
	}
	average.x /= points.length;
	average.y /= points.length;
	return average;
}
// WHY: on Linux a middle click pastes what is selected anywhere on the screen. On the picture that
// is nearly always text, so all it gave was an error message. (In a text box it still pastes.)
$canvas_area.on("mouseup", (event) => {
	if (event.button === 1 && !event.target.isContentEditable) {
		event.preventDefault();
	}
});
/** When there are multiple pointers (i.e. for touch); see canvas_pointer_move for other pointer types. */
function quick_undo() {
	// If you press two fingers quickly, it shouldn't make a new history entry.
	// But if you draw something and then press a second finger to clear it, it should let you redo.
	const discard_document_state = first_pointer_time && performance.now() - first_pointer_time < discard_quick_undo_period;
	cancel(false, discard_document_state);
	pointer_active = false; // NOTE: pointer_active used in cancel(); must be set after cancel()
}
$canvas_area.on("pointerdown", (event) => {
	if (
		document.activeElement instanceof HTMLElement && // exists and (for type checker:) has blur()
		document.activeElement !== document.body &&
		document.activeElement !== document.documentElement &&
		// (The open text keeps it: a phone's keyboard would go and come back.)
		!textbox?.$el[0].contains(event.target)
	) {
		// Allow unfocusing dialogs etc. in order to use keyboard shortcuts
		document.activeElement.blur();
	}

	if (pointers.every((pointer) =>
		// prevent multitouch panning in case of dragging across iframe boundary with a mouse/pen
		// Note: there can be multiple active primary pointers, one per pointer type
		!(pointer.isPrimary && (pointer.pointerType === "mouse" || pointer.pointerType === "pen"))
		// @TODO: handle case of dragging across iframe boundary with touch
	)) {
		pointers.push({
			pointerId: event.pointerId,
			pointerType: event.pointerType,
			// isPrimary not available on jQuery.Event, and originalEvent not available in synthetic case
			// @ts-ignore
			isPrimary: event.originalEvent && event.originalEvent.isPrimary || event.isPrimary,
			x: event.clientX,
			y: event.clientY,
		});
	}
	if (pointers.length === 1) {
		first_pointer_time = performance.now();
	}
	if (pointers.length == 2) {
		last_zoom_pointer_distance = Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y);
		pan_last_pos = average_points(pointers);
		// pan_start_magnification = magnification;
	}
	if (pointers.length >= 2) {
		quick_undo(); // (here too: the second finger may be next to the canvas)
	}
});
$G.on("pointerup pointercancel", (event) => {
	// Workaround for https://bugzilla.mozilla.org/show_bug.cgi?id=1583480
	// In Firefox on Windows, using a Wacom pen tablet, with Windows Ink disabled*, the pointerId changes constantly.
	// This was causing a problem where you could only interact with the canvas once before it would stop responding,
	// because `pointers` was non-empty so it was treated as a cancel/zoom/pan gesture.
	// Unfortunately, while this fix is effective, it reveals a related Firefox bug https://bugzilla.mozilla.org/show_bug.cgi?id=1584314
	// where the pointer events are out of order, causing a barbed wire effect on pencil strokes.
	// (Tested on Firefox 143 on Windows 11. Both bugs are 6+ years old.)
	// A workaround for the latter bug could be to buffer pointer events and reorder them by pointerId, keeping in mind that pointerIds will cycle,
	// although it's an implementation detail that shouldn't be depended on. This will necessarily add some latency, although if done smartly,
	// we could still draw the latest pointer positions available, revising the tail end of the stroke when out-of-order events arrive,
	// rather than keeping an invisible leading edge of the stroke.
	// (*Enabling Windows Ink means you can't select text in webpages, among other things.)
	if (event.pointerId !== undefined && !pointers.some((pointer) => pointer.pointerId === event.pointerId) && pointers.length > 0) {
		pointers = [];
		return;
	}

	// Normal pointer release handling
	pointers = pointers.filter((pointer) =>
		pointer.pointerId !== event.pointerId
	);
});
$G.on("pointermove", (event) => {
	for (const pointer of pointers) {
		if (pointer.pointerId === event.pointerId) {
			pointer.x = event.clientX;
			pointer.y = event.clientY;
		}
	}
	if (pointers.length >= 2) {
		const current_pos = average_points(pointers);
		const distance = Math.hypot(pointers[0].x - pointers[1].x, pointers[0].y - pointers[1].y);
		const difference_in_distance = distance - last_zoom_pointer_distance;
		let new_magnification = magnification;
		if (Math.abs(difference_in_distance) > 60) {
			last_zoom_pointer_distance = distance;
			if (difference_in_distance > 0) {
				new_magnification *= 1.5;
			} else {
				new_magnification /= 1.5;
			}
		}
		const limits = active_chrome()?.zoom_limits ?? { min: 0.5, max: 40 };
		new_magnification = Math.max(limits.min, Math.min(new_magnification, limits.max));
		if (new_magnification != magnification) {
			set_magnification(new_magnification, to_canvas_coords({ clientX: current_pos.x, clientY: current_pos.y }));
		}
		const difference_in_x = current_pos.x - pan_last_pos.x;
		const difference_in_y = current_pos.y - pan_last_pos.y;
		$canvas_area.scrollLeft($canvas_area.scrollLeft() - difference_in_x);
		$canvas_area.scrollTop($canvas_area.scrollTop() - difference_in_y);
		pan_last_pos = current_pos;
	}
});
// #endregion

// #region Primary Canvas Interaction (continued)
$canvas.on("pointerdown", (e) => {
	update_canvas_rect();

	// NOTE: this relies on event handler order for pointerdown
	// pointer is not added to pointers yet
	if (pointers.length >= 1) {
		quick_undo();
		return;
	}

	pointer_active = !!(e.buttons & (1 | 2)); // as far as tools are concerned
	pointer_type = e.pointerType;
	pointer_buttons = e.buttons;
	$G.one("pointerup", (e) => {
		pointer_active = false;
		update_helper_layer(e);

		if (!pointer_over_canvas && update_helper_layer_on_pointermove_active) {
			$G.off("pointermove", update_helper_layer);
			update_helper_layer_on_pointermove_active = false;
		}
	});

	if (e.button === 0) {
		reverse = false;
	} else if (e.button === 2) {
		reverse = true;
	} else {
		return;
	}
	// WHY only now: a middle click is no gesture, and nothing would forget this state again.
	// The next cancel() (Escape, or before an image command) went back to it, over all
	// that was done since.
	history_node_to_cancel_to = current_history_node;

	button = e.button;
	ctrl = e.ctrlKey;
	shift = e.shiftKey || shift_lock;
	pointer_start = pointer_previous = pointer = to_canvas_coords(e);
	straight = null;

	const interval_ids = [];
	selected_tools.forEach((selected_tool) => {
		if (selected_tool.paint || selected_tool.pointerdown) {
			tool_go(selected_tool, "pointerdown");
		}
		if (selected_tool.paint_on_time_interval != null) {
			interval_ids.push(setInterval(() => {
				tool_go(selected_tool);
			}, selected_tool.paint_on_time_interval));
		}
	});

	$G.on("pointermove", canvas_pointer_move);

	$G.one("pointerup", (e, canceling, no_undoable) => {
		button = undefined;
		reverse = false;

		if (e.clientX !== undefined) { // may be synthetic event without coordinates
			pointer = to_canvas_coords(e);
		}
		// don't create undoables if you're two-finger-panning
		// @TODO: do any tools use pointerup for cleanup?
		if (!no_undoable) {
			selected_tools.forEach((selected_tool) => {
				selected_tool.pointerup?.(main_ctx, pointer.x, pointer.y);
			});
		}

		if (selected_tools.length === 1) {
			// (A pinch with the Color picker is no use of it: it stays. The Win98 UI does as upstream.)
			if (selected_tool.deselect && !(no_undoable && get_ui_family() === "just")) {
				select_tools(return_to_tools);
			}
		}
		$G.off("pointermove", canvas_pointer_move);
		for (const interval_id of interval_ids) {
			clearInterval(interval_id);
		}

		if (!canceling) {
			history_node_to_cancel_to = null;
		}
	});

	update_helper_layer(e);
});
// #endregion

// #region Deselection / Selection Prevention
$canvas_area.on("pointerdown", (e) => {
	if (e.button === 0) {
		if ($canvas_area.is(e.target)) {
			if (selection) {
				deselect();
			}
		}
	}
});

function prevent_selection($el) {
	$el.on("mousedown selectstart contextmenu", (e) => {
		if (e.isDefaultPrevented()) {
			return;
		}
		if (
			e.target instanceof HTMLSelectElement ||
			e.target instanceof HTMLTextAreaElement ||
			(e.target instanceof HTMLElement && e.target.isContentEditable) ||
			(e.target instanceof HTMLLabelElement && e.type !== "contextmenu") ||
			(e.target instanceof HTMLInputElement && e.target.type !== "color")
		) {
			return;
		}
		if (e.button === 1) {
			return; // allow middle-click scrolling
		}
		e.preventDefault();
		// we're just trying to prevent selection
		// but part of the default for mousedown is *deselection*
		// so we have to do that ourselves explicitly
		// (Not in a text that keeps the focus: without its caret, what is typed next is lost.)
		if (!(document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable)) {
			window.getSelection().removeAllRanges();
		}
	});
}

prevent_selection($app);
// #endregion

// Stop drawing (or dragging or whatever) if you Alt+Tab or whatever, or the system takes the touch away
$G.on("blur pointercancel", () => {
	$G.triggerHandler("pointerup");
});

// #region Fullscreen Handling for iOS
// For Safari on iPad, Fullscreen mode overlays the system bar, completely obscuring our menu bar.
// See CSS .fullscreen handling (and exit_fullscreen_if_ios) for more info.
function iOS() {
	return (
		[
			"iPad Simulator",
			"iPhone Simulator",
			"iPod Simulator",
			"iPad",
			"iPhone",
			"iPod",
		].includes(navigator.platform) ||
		// iPad on iOS 13 detection
		(navigator.userAgent.includes("Mac") && "ontouchend" in document)
	);
}
$("html").toggleClass("ios", iOS());
$G.on("fullscreenchange webkitfullscreenchange", () => {
	// const fullscreen = $G.is(":fullscreen") || $G.is(":-webkit-full-screen"); // gives "Script error."
	const fullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
	// $status_text.text(`fullscreen: ${fullscreen}`);
	$("html").toggleClass("fullscreen", fullscreen);
});
// #endregion
