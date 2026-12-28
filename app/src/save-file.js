// @ts-check
/* global localize, system_file_handle */
// Writing files (D-102): over the one that was opened, into one from the system's own window, or as a
// download. Loaded with the first save (D-048).
//
// The browser writes into a copy and puts it in the file's place at the end: whatever fails, the opened file stays whole.
// (Not one that is replaced in the system's window: Chromium empties it as soon as it is chosen.)
import { $DialogWindow } from "./$ToolWindow.js";
import { PROJECT_FORMAT, project_formats } from "./file-format-data.js";
import { can_be_written, check_project } from "./functions.js";
import { get_file_extension, load_script, start_in_field } from "./helpers.js";
import { uses_system_windows } from "./theme.js";

/** @typedef {Pick<SaveFileDialogOptions, "getBlob" | "savedCallbackUnreliable">} Steps */

/**
 * @param {FileSystemFileHandle} handle
 * @param {string} format_id
 * @param {Steps} steps
 * @returns {Promise<boolean>} false: there was nothing to write, and the user knows why
 */
async function write(handle, format_id, { getBlob, savedCallbackUnreliable }) {
	const blob = await getBlob(format_id);
	if (!blob) {
		return false;
	}
	const file = await handle.createWritable();
	await file.write(blob);
	await file.close();
	savedCallbackUnreliable?.({ newFileName: handle.name, newFileFormatID: format_id, newFileHandle: handle, newBlob: await handle.getFile() });
	return true;
}

/**
 * Writes over a file that was opened or saved before.
 * @param {FileSystemFileHandle} handle
 * @param {string} format_id
 * @param {number | null} last_saved when it was changed last, as far as this drawing knows (ms since 1970); null: never mind
 * @param {Steps} steps
 */
async function save_into(handle, format_id, last_saved, steps) {
	// WHY not after the picture is packed: the browser asks only for some seconds after the key or the click.
	if ((await handle.requestPermission?.({ mode: "readwrite" }) ?? "granted") !== "granted") {
		throw new DOMException("The browser may not write to the file.", "NotAllowedError");
	}
	const { lastModified } = await handle.getFile(); // (one that was moved away or deleted: this fails, and writing would make a new one there)
	// WHY: File > Recent opens our copy of a drawing, and another window or program can have the file open. What was
	// saved there since would be gone without a word.
	if (last_saved !== null && lastModified !== last_saved) {
		throw new DOMException("The file is another one by now.", "InvalidModificationError");
	}
	await write(handle, format_id, steps);
}

/**
 * The name with an extension of the format; one that it has already stays, e.g. .jpeg or .dib.
 * @param {string} name
 * @param {FileFormat} format
 * @param {boolean} [add] also to a name without any
 */
function name_for(name, { extensions }, add = true) {
	// This way of removing the file extension doesn't scale very well! But I don't want to delete text the user wanted like in case of a version number...
	const without_extension = name.replace(/\.(\w{1,3}|apng|jpeg|jfif|tiff|webp|paint|psppalette|sketchpalette|gimp|colors|scss|sass|less|styl|html|theme|themepack)$/i, "");
	const extension = name.slice(without_extension.length + 1).toLowerCase(); // without dot
	return extensions.includes(extension) || (!extension && !add) ? name : `${without_extension}.${extensions[0]}`;
}

/**
 * Asks for a file in the system's own window, then writes it.
 * @param {SaveFileDialogOptions} options
 */
async function save_with_system_window({ formats, defaultFileName, defaultFileFormatID, only_default_format, ...steps }) {
	const asked = formats.find(({ formatID }) => formatID === defaultFileFormatID && (only_default_format || can_be_written(formatID))) ?? formats[0];
	if (!can_be_written(asked.formatID)) {
		await steps.getBlob(asked.formatID); // (says so)
		return;
	}
	if (asked.formatID === PROJECT_FORMAT) {
		await check_project();
	}
	// (Of the bitmaps only one: the window does not tell which kind was chosen, only the name.)
	const others = formats.filter(({ formatID, extensions }) => can_be_written(formatID) && !/bpp$/.test(formatID) && extensions[0] !== asked.extensions[0]);
	let handle;
	try {
		handle = await window.showSaveFilePicker({
			suggestedName: name_for(defaultFileName, asked),
			...(system_file_handle && { startIn: system_file_handle }), // (its folder)
			types: [asked, ...(only_default_format ? [] : others)].map(({ name, formatID, extensions }) => ({
				description: name,
				accept: /** @type {any} */ ({ [formatID]: extensions.map((extension) => `.${extension}`) }),
			})),
		});
	} catch (error) {
		if (["AbortError", "NotAllowedError"].includes(error.name)) {
			return; // (canceled, or the window is there already)
		}
		throw error;
	}
	// The name decides. (A picture can become a project so, but not a project a picture: it would lose its layers unasked.)
	const extension = get_file_extension(handle.name).toLowerCase();
	const format = asked.formatID === PROJECT_FORMAT ? asked :
		[asked, ...others, ...project_formats].find(({ extensions }) => extensions.includes(extension)) ?? asked;
	let is_written = false;
	try {
		is_written = await write(handle, format.formatID, steps);
	} finally {
		if (!is_written) {
			// (The window has made it, or emptied the one to be replaced: nothing empty stays.)
			await handle.getFile().then(({ size }) => size || handle.remove?.()).catch(() => { });
		}
	}
}

/**
 * Our own window, where the browser has none, on a phone and in the Win98 UI: for a download.
 * @param {SaveFileDialogOptions} options
 * @returns {Promise<{ newFileName: string, newFileFormatID: string }>} canceled: it stays pending
 */
function ask_for_name({ dialogTitle, defaultFileName = "", defaultFileFormatID, formats }) {
	return new Promise((resolve) => {
		const $w = $DialogWindow(dialogTitle);
		$w.addClass("save-as");

		// This is needed to prevent the keyboard from closing when you tap the file name input! in FF mobile
		// @TODO: Investigate this in os-gui.js; is it literally just the browser default behavior to focus a div with tabindex that's the parent of an input?
		// That'd be crazy, right?
		$w.$content.attr("tabIndex", null);

		// @TODO: hotkeys (N, T, S, Enter, Esc)
		$w.$main.append(`
			<label>
				${localize("File name:")}
				<input type="text" class="file-name inset-deep"/>
			</label>
			<label>
				${localize("Save as type:")}
				<select class="file-type-select inset-deep"></select>
			</label>
		`);
		const $file_type = $w.$main.find(".file-type-select");
		const $file_name = $w.$main.find(".file-name");

		for (const format of formats) {
			$file_type.append($("<option>").val(format.formatID).text(format.nameWithExtensions));
		}
		$file_name.val(defaultFileName);

		const get_selected_format = () => formats.find((format) => format.formatID === $file_type.val());

		// Select file type when typing file name
		const select_file_type_from_file_name = () => {
			const extension = get_file_extension(String($file_name.val())).toLowerCase();
			// (Not a different type with the same extension; of the bitmaps the last one, with all colors.)
			const format = [get_selected_format(), ...[...formats].reverse()].find(({ extensions }) => extensions.includes(extension));
			if (format) {
				$file_type.val(format.formatID);
			}
		};
		$file_name.on("input", select_file_type_from_file_name);
		if (formats.some((format) => format.formatID === defaultFileFormatID)) {
			$file_type.val(defaultFileFormatID);
		} else {
			select_file_type_from_file_name();
		}

		// Change file extension when selecting file type, and initially
		const update_extension = (add = false) => { $file_name.val(name_for(String($file_name.val()), get_selected_format(), add)); };
		$file_type.on("change", () => { update_extension(); });
		update_extension();

		$w.$Button(localize("Save"), () => {
			$w.close();
			update_extension(true);
			resolve({ newFileName: String($file_name.val()), newFileFormatID: String($file_type.val()) });
		}, { type: "submit" });
		$w.$Button(localize("Cancel"), () => {
			$w.close();
		});

		$w.center();
		// For mobile devices with on-screen keyboards, move the window to the top
		if (window.innerWidth < 500 || window.innerHeight < 700) {
			$w.css({ top: 20 });
		}

		start_in_field(/** @type {HTMLInputElement} */ ($file_name[0]));
	});
}

/** @param {SaveFileDialogOptions} options */
async function save_as(options) {
	if (uses_system_windows()) {
		await save_with_system_window(options);
		return;
	}
	const { newFileName, newFileFormatID } = await ask_for_name(options);
	const blob = await options.getBlob(newFileFormatID);
	if (blob) {
		await load_script("lib/FileSaver.js");
		saveAs(blob, newFileName);
		options.savedCallbackUnreliable?.({ newFileName, newFileFormatID, newFileHandle: null, newBlob: blob });
	}
}

export { save_as, save_into };
