// @ts-check
/* global AccessKeys, MENU_DIVIDER, localize */
// The drawings that were open here before, each from its autosave (D-079): File > Recent, and
// "Earlier drawings" in the History window. Windows 11 Paint's Recent has only the files' names.
// Loaded when the File menu or the History window is first opened (D-048).
import { get_recent_drawings, open_drawing } from "../sessions.js";
import { LOCALE, el } from "./just-ui.js";

/** @typedef {import("../sessions.js").RecentDrawing} RecentDrawing */

/** As in just.css (px). */
const THUMBNAIL = { width: 52, height: 38 };
const ITEM_HEIGHT = 46;
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });

/** The list as it was last read. @type {RecentDrawing[]} */
let drawings = [];

async function refresh_recent() {
	drawings = await get_recent_drawings().catch(() => []); // (no storage: no drawings)
	const keys = new Set(drawings.map(key_of));
	for (const key of thumbnails.keys()) {
		if (!keys.has(key)) {
			thumbnails.delete(key);
		}
	}
	return drawings;
}

/** The switch in Settings was turned off: nothing of it stays in memory (D-082). */
function forget_recent() {
	drawings = [];
	thumbnails.clear();
}

// #region Small pictures
/** Of the drawings in the list, once they were shown. @type {Map<string, Promise<ImageBitmap | null>>} */
const thumbnails = new Map();
/** @param {RecentDrawing} drawing */
const key_of = ({ id, saved }) => `${id} ${saved}`;
/** @type {Promise<unknown>} */
let last_decoded = Promise.resolve();
/**
 * @param {Blob} image - a PNG
 * @returns {Promise<ImageBitmap>} at most as big as a small picture on this screen
 */
async function decode_small(image) {
	// The size of a PNG is at a fixed place in it.
	const header = new DataView(await image.slice(16, 24).arrayBuffer());
	const width = header.getUint32(0);
	const height = header.getUint32(4);
	const scale = Math.min(1, THUMBNAIL.width * devicePixelRatio / width, THUMBNAIL.height * devicePixelRatio / height);
	return createImageBitmap(image, {
		resizeWidth: Math.max(1, Math.round(width * scale)),
		resizeHeight: Math.max(1, Math.round(height * scale)),
		resizeQuality: "medium",
	});
}
/** @param {RecentDrawing} drawing */
function make_thumbnail(drawing) {
	const canvas = el("canvas", "just-recent-thumbnail");
	canvas.width = Math.round(THUMBNAIL.width * devicePixelRatio);
	canvas.height = Math.round(THUMBNAIL.height * devicePixelRatio);
	const key = key_of(drawing);
	let thumbnail = thumbnails.get(key);
	if (!thumbnail) {
		// WHY one after another: each is decoded in its full size first (a photo: 50 MB).
		thumbnail = last_decoded.then(() => decode_small(drawing.image)).catch(() => null);
		last_decoded = thumbnail;
		thumbnails.set(key, thumbnail);
	}
	thumbnail.then((bitmap) => {
		if (bitmap) {
			canvas.getContext("2d").drawImage(bitmap, Math.round((canvas.width - bitmap.width) / 2), Math.round((canvas.height - bitmap.height) / 2));
		}
	});
	return canvas;
}
// #endregion

/** @param {RecentDrawing} drawing */
function describe({ file, saved }) {
	const today = new Date().toDateString() === new Date(saved).toDateString();
	const time = TIME.format(saved);
	return {
		name: file.name || localize("Untitled"),
		when: today ? time : DAY.format(saved),
		// It is our copy: the file may have changed since, and Brave cannot tell.
		note: file.name ? localize("As it was here on %1, without later changes to the file", `${DAY.format(saved)}, ${time}`) : "",
	};
}

function make_recent_items() {
	// (A menu does not scroll: on a low screen only as many as fit. The others are in History.)
	const fitting = Math.max(1, Math.floor((innerHeight - 50) / ITEM_HEIGHT));
	/** @type {OSGUIMenuFragment[]} */
	const items = drawings.slice(0, fitting).map((drawing) => {
		const { name, when } = describe(drawing);
		return {
			label: AccessKeys.escape(name),
			shortcutLabel: when,
			iconElement: make_thumbnail(drawing),
			action: () => { open_drawing(drawing.id); },
		};
	});
	if (drawings.some(({ file }) => file.name)) {
		// (One line under the list: a tooltip would lie over the next drawing.)
		items.push(MENU_DIVIDER, { label: localize("Copies kept here, without later changes to the files"), enabled: false });
	}
	return items;
}

/**
 * "Earlier drawings", under the steps of the History window; hidden while there are none.
 */
function make_earlier_drawings() {
	const grid = el("div", "just-earlier-grid");
	const section = el("section", "just-earlier", [el("h2", "", [localize("Earlier drawings")]), grid]);
	section.hidden = true;
	const refresh = async () => {
		await refresh_recent();
		grid.replaceChildren(...drawings.map((drawing) => {
			const { name, when, note } = describe(drawing);
			const button = el("button", "just-earlier-drawing", [make_thumbnail(drawing)]);
			button.type = "button";
			button.setAttribute("aria-label", `${name}, ${when}`);
			button.dataset.tooltip = note ? `${name}\n${note}` : `${name}, ${when}`;
			button.addEventListener("click", () => { open_drawing(drawing.id); });
			return button;
		}));
		section.hidden = drawings.length === 0;
	};
	return { section, refresh };
}

export { forget_recent, make_earlier_drawings, make_recent_items, refresh_recent };
