// @ts-check
/* global file_format:writable, file_name:writable, saved:writable, system_file_handle:writable */
/* global current_history_node, localize, main_canvas, pointer_active, redos, root_history_node, selection, text_tool_font, textbox, undos */
import { $DialogWindow } from "./$ToolWindow.js";
// import { localize } from "./app-localization.js";
import { are_you_sure, cancel, deselect, file_info, open_from_image_info, read_image_file, redo, reset_document, restore_layers, show_error_message, undo, update_title } from "./functions.js";
import { $G, debounce, free_canvas, make_canvas } from "./helpers.js";
import { draw_layers, get_layers, is_empty, whole_canvas } from "./layers.js";
import { storage_quota_exceeded } from "./manage-storage.js";
import { showMessageBox } from "./msgbox.js";
import { draw_snapshot, empty_picture, whole_picture } from "./picture-snapshots.js";
import { asks_about_unsaved, autosave_store, recent_since, remembers_recent } from "./storage.js";
import { get_ui_family } from "./theme.js";

const log = (...args) => {
	window.console?.log(...args);
};

let localStorageAvailable = false;
try {
	localStorage._available = true;
	localStorageAvailable = localStorage._available;
	delete localStorage._available;
} catch (_error) { /* ignore */ }

const match_threshold = 1; // 1 is just enough for a workaround for Brave browser's farbling: https://github.com/1j01/jspaint/issues/184
const canvas_has_any_apparent_image_data = (canvas, threshold) =>
	threshold < 0 || canvas.ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v) => v > threshold);

/** @type {Worker | undefined} */
let autosave_worker;
let worker_unavailable = false;
let worker_job_id = 0;
/** @type {Map<number, {resolve: (blob: Blob | null | Promise<Blob | null>) => void, canvas: PixelCanvas, still_wanted: () => boolean, threshold: number}>} */
const worker_jobs = new Map();
/** How long the autosave Worker lives with nothing to do (ms). */
const WORKER_IDLE_MS = 5000;
// WHY it ends when idle: a living Worker costs ~8 MB of renderer memory
// (measured, PSS), and autosaves come at most once a second of quiet.
const end_idle_worker = debounce(() => {
	if (autosave_worker && worker_jobs.size === 0) {
		autosave_worker.terminate();
		autosave_worker = undefined;
	}
}, WORKER_IDLE_MS);
/**
 * Encodes the picture as PNG, or gives null when it is blank.
 * The picture is copied now (synchronously), so the canvas may change at once.
 * WHY a Worker (D-035 amendment, Q46): the blank check and the encoding read
 * the whole picture back, which froze the main thread for ~190 ms on a
 * 3000x2000 picture, a second after the last stroke - long enough to freeze
 * the next stroke. `createImageBitmap` copies the canvas on the GPU (the
 * copy is taken during the call, per the HTML spec), and the Worker does
 * the readbacks. Without Worker/OffscreenCanvas: the old way, on this thread.
 * @param {PixelCanvas} canvas
 * @param {() => boolean} [still_wanted] - false when `canvas` may since show
 *   another document (it is the live canvas, and its session ended): then the
 *   main-thread fallback gives null instead of encoding the wrong picture
 * @param {number} [threshold] - no channel is above it: blank. -1: never
 * @returns {Promise<Blob | null>}
 */
function encode_unless_blank(canvas, still_wanted = () => true, threshold = match_threshold) {
	if (!autosave_worker && !worker_unavailable) {
		worker_unavailable = true;
		if (typeof OffscreenCanvas === "function" && typeof createImageBitmap === "function") {
			try {
				// WHY not from its file directly: for the browser that is a new start of the app, and it
				// asks the server for a new version: after every pause while drawing (D-083).
				const script = `importScripts(${JSON.stringify(new URL("src/autosave-worker.js", document.baseURI).href)});`;
				const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
				autosave_worker = new Worker(url);
				URL.revokeObjectURL(url);
				autosave_worker.onmessage = ({ data }) => {
					if (data.error) {
						// e.g. no OffscreenCanvas 2D or no memory for it in a Worker:
						// it would fail every time.
						give_up_worker(`Autosave worker failed: ${data.error}`);
						return;
					}
					const job = worker_jobs.get(data.id);
					worker_jobs.delete(data.id);
					job?.resolve(data.blob);
					end_idle_worker();
				};
				// The script failed to load or run.
				autosave_worker.onerror = (event) => {
					event.preventDefault();
					give_up_worker(`Autosave worker failed: ${event.message || "could not load"}`);
				};
				worker_unavailable = false;
			} catch (error) {
				log("Autosave worker unavailable:", error);
			}
		}
	}
	if (!autosave_worker) {
		return encode_on_main_thread(canvas, threshold);
	}
	const worker = autosave_worker;
	const id = ++worker_job_id;
	const result = new Promise((resolve) => {
		worker_jobs.set(id, { resolve, canvas, still_wanted, threshold });
	});
	// WHY one catch for both steps: a throw in the second one used to
	// leave the job waiting for ever, and every later autosave behind it (D-049).
	createImageBitmap(canvas).then((bitmap) => {
		worker.postMessage({ id, bitmap, threshold }, [bitmap]);
	}).catch((error) => {
		// (e.g. no memory for the copy): this one on the main thread.
		log("Autosave copy failed:", error);
		const job = worker_jobs.get(id);
		worker_jobs.delete(id);
		job?.resolve(job.still_wanted() ? encode_on_main_thread(job.canvas, job.threshold) : null);
		end_idle_worker();
	});
	return /** @type {Promise<Blob | null>} */ (result);
}
/**
 * The main thread does the work from now on, also for the saves that were
 * waiting (unless their canvas may show another document by now).
 * @param {string} reason
 */
function give_up_worker(reason) {
	log(reason);
	autosave_worker?.terminate();
	autosave_worker = undefined;
	worker_unavailable = true;
	for (const job of worker_jobs.values()) {
		job.resolve(job.still_wanted() ? encode_on_main_thread(job.canvas, job.threshold) : null);
	}
	worker_jobs.clear();
}

/**
 * @param {PixelCanvas} canvas
 * @returns {Promise<Blob | null>} null when the canvas is blank
 */
function encode_on_main_thread(canvas, threshold) {
	return new Promise((resolve, reject) => {
		// (Inside the promise: reading the pixels can throw, see D-049 above.)
		if (!canvas_has_any_apparent_image_data(canvas, threshold)) {
			resolve(null);
			return;
		}
		canvas.toBlob((blob) => {
			if (blob) {
				resolve(blob);
			} else {
				reject(new Error("toBlob gave no image"));
			}
		}, "image/png");
	});
}

/** What lies open on the picture, or on its active layer. */
const open_objects = () => [selection, textbox?.editor.text ? textbox : null].filter((object) => object?.canvas);
/**
 * The picture as it is shown: the canvas with the selection on it.
 * WHY: a selection cuts its pixels out of the canvas as soon as it is made
 * (upstream `OnCanvasSelection.cut_out_background`), so the canvas alone has
 * a hole there, filled with color 2 (white in the Just UI). Stored like that, a reload lost the
 * selected part, with no undo step to bring it back (Q53 note). Drawn the
 * way deselecting draws it (`OnCanvasSelection.draw`).
 * @param {boolean} copy - a copy even without a selection
 * @returns {PixelCanvas}
 */
function picture_as_shown(copy) {
	const objects = open_objects();
	if (!objects.length) {
		return copy ? make_canvas(whole_canvas()) : whole_canvas();
	}
	const { width, height } = main_canvas;
	const picture = get_layers() ? make_canvas(width, height) : make_canvas(main_canvas);
	const draw_objects = (/** @type {CanvasRenderingContext2D} */ ctx) => { objects.forEach((object) => { object.draw_on(ctx); }); };
	if (get_layers()) {
		draw_layers(picture.ctx, { x1: 0, y1: 0, x2: width, y2: height }, draw_objects);
	} else {
		draw_objects(picture.ctx);
	}
	return picture;
}
// #region Layers (D-094)
/** The PNG of each layer that has been stored: only what changed is encoded again. Null: an empty one. @type {WeakMap<object, Blob | null>} */
const layer_files = new WeakMap();
/** A layer as it is shown: the active one with the selection or the text on it. @param {import("./layers.js").Layer} layer @param {boolean} has_objects */
function layer_as_shown({ picture }, has_objects) {
	// (Of the active one the canvas, not its snapshot: what a selection leaves out is only there.)
	const canvas = has_objects ? make_canvas(main_canvas) : make_canvas(1, 1);
	if (has_objects) {
		open_objects().forEach((object) => { object.draw_on(canvas.ctx); });
	} else {
		draw_snapshot(canvas.ctx, picture);
	}
	return canvas;
}
/**
 * All layers as they are now, for the autosave.
 * @returns {Promise<import("./storage.js").StoredLayers | undefined>}
 */
async function encode_layers() {
	const layers = get_layers();
	if (!layers) {
		return undefined;
	}
	// (Copied at once: it goes on changing. The snapshots never do.)
	const with_objects = open_objects().length > 0 ? layer_as_shown(layers.list[layers.active], true) : null;
	const list = [];
	for (const [i, layer] of layers.list.entries()) {
		const { picture, hidden } = layer;
		if (i === layers.active && with_objects) {
			list.push({ image: await encode_unless_blank(with_objects), hidden });
			continue;
		}
		if (!layer_files.has(picture)) {
			const copy = is_empty(picture) ? null : layer_as_shown(layer, false);
			const image = copy && await encode_unless_blank(copy);
			free_canvas(copy);
			if (!image && copy) {
				// WHY asked again next time: all of it was erased, or the browser is out of memory and gave nothing.
				list.push({ image: null, hidden });
				continue;
			}
			layer_files.set(picture, image);
		}
		list.push({ image: layer_files.get(picture), hidden });
	}
	return { ...layers, list };
}
/** Steps of the history whose layers had something on them when they were stored. @type {WeakSet<HistoryNode>} */
const had_something = new WeakSet();
/**
 * Whether all layers can be blank with nothing lost: on the way to this step there was one where nothing had ever been
 * drawn on them, and nothing was stored since. WHY not this step alone: a new size, Merge down or a selection makes a
 * picture of an empty layer, too, as blank as one that was lost ("Recover Document").
 * @param {HistoryNode} step
 */
function may_be_empty(step) {
	for (let at = step; at && !had_something.has(at); at = at.parent) {
		if (at.layers?.list.every(({ picture }) => is_empty(picture))) {
			return true;
		}
	}
	return false;
}
/** The same for a window that closes: what is not encoded yet goes as it is (see hand_over). */
function layers_to_hand_over() {
	const layers = get_layers();
	return layers ? {
		...layers,
		list: layers.list.map((layer, i) => {
			const { picture, hidden } = layer;
			const has_objects = i === layers.active && open_objects().length > 0;
			if (!has_objects && (is_empty(picture) || layer_files.has(picture))) {
				return { image: layer_files.get(picture) ?? null, hidden };
			}
			const canvas = layer_as_shown(layer, has_objects);
			const copy = new OffscreenCanvas(canvas.width, canvas.height);
			copy.getContext("2d").drawImage(canvas, 0, 0);
			free_canvas(canvas);
			return { image: copy.transferToImageBitmap(), hidden };
		}),
	} : undefined;
}
/**
 * From an autosave.
 * @param {import("./storage.js").StoredLayers} stored
 * @param {number} width
 * @param {number} height
 * @returns {Promise<import("./layers.js").Layers>}
 */
async function read_layers({ list, active, background }, width, height) {
	if (!list?.[active] || typeof background?.color !== "string") {
		throw new Error("The layers are not in a form this version knows");
	}
	const layers = await Promise.all(list.map(async ({ image, hidden }) => {
		if (!image) {
			return { hidden, picture: empty_picture(width, height) };
		}
		// (As read_image_file() decodes a PNG.)
		const picture = whole_picture(await createImageBitmap(image, { colorSpaceConversion: "none" }));
		if (picture.width !== width || picture.height !== height) {
			throw new Error("A layer has another size than the picture");
		}
		layer_files.set(picture, image);
		return { hidden, picture };
	}));
	return { list: layers, active, background };
}
// #endregion
/**
 * What picture_as_shown() is made of, to tell whether it changed. (The history and the
 * selection make a new image for every change of the pixels.)
 */
const get_shown = () => [current_history_node.picture, current_history_node.layers, selection?.get_image(), selection?.x, selection?.y,
	...(textbox?.editor.text ? [textbox.editor.runs ?? textbox.editor.text, textbox.x, textbox.y, textbox.width, textbox.angle, JSON.stringify(text_tool_font), textbox.late_image] : [null, 0, 0, 0, 0, "", null])];

let $recovery_window;
/** Whether there was a picture the autosave left out while that window was there. */
let autosave_skipped = false;
function show_recovery_window(no_longer_blank) {
	$recovery_window?.close();
	const $w = $recovery_window = $DialogWindow();
	$w.on("close", () => {
		$recovery_window = null;
		if (autosave_skipped) { // (not a blank one: that would open this window again)
			autosave_skipped = false;
			current_session?.save_image_to_storage_soon();
		}
	});
	$w.title(localize("Recover Document"));
	let backup_impossible = false;
	try { window.localStorage.getItem("bogus test key"); } catch (_error) { backup_impossible = true; }
	// TODO: get rid of this invasive dialog https://github.com/1j01/jspaint/issues/325
	// It appears when it shouldn't, in basic scenarios like Ctrl+A in a transparent document,
	// and it gets bigger once you edit the document, which feels... almost aggressive.
	// That said, I've made it more compact and delineated the expanded section with a horizontal rule,
	// so it doesn't feel as much like it's changed out from under you and you have to re-read it.
	$w.$main.append($(`
		<p>${localize("Woah! The canvas became empty.")}</p>
		<p>${localize("If this was on purpose, please ignore this message.")}</p>
		<p>${localize("If the canvas was cleared due to memory usage,<br>click Undo to recover the document.")}</p>
		<!--<p>Remember to save with <b>File > Save</b>!</p>-->
		${backup_impossible ?
			`<p>${localize("<b>Note:</b> No automatic backup is possible unless you enable Cookies in your browser.")}</p>` :
			(
				no_longer_blank ?
					`<hr>
					<p style="opacity: 0.8; font-size: 0.9em;">${localize("Auto-save is paused while this dialog is open.")}</p>
					<p style="opacity: 0.8; font-size: 0.9em;">${localize("(See <b>File &gt; Manage Storage</b> to view backups.)")}</p>` :
					""
			)
		}
	`));

	const $undo = $w.$Button(localize("Undo"), () => {
		undo();
	});
	const $redo = $w.$Button(localize("Redo"), () => {
		redo();
	});
	const update_buttons_disabled = () => {
		$undo.prop("disabled", undos.length < 1);
		$redo.prop("disabled", redos.length < 1);
	};
	$G.on("session-update.session-hook", update_buttons_disabled);
	update_buttons_disabled();

	$w.$Button(localize("Close"), () => {
		$w.close();
	});
	$w.center();

	$w.find("button:enabled").focus();
}

let last_undos_length = undos.length;
/**
 * @param {boolean} has_image_data - the canvas is not blank
 */
function handle_data_loss(has_image_data) {
	const window_is_open = $recovery_window && !$recovery_window.closed;
	let save_paused = false;
	if (!has_image_data) {
		if (!window_is_open) {
			show_recovery_window();
		}
		save_paused = true;
	} else if (window_is_open) {
		if (undos.length > last_undos_length) {
			show_recovery_window(true);
		}
		autosave_skipped = true;
		save_paused = true;
	}
	last_undos_length = undos.length;
	return save_paused;
}

/** How long the picture stays unchanged, with no pointer down, before the autosave (ms). */
const AUTOSAVE_QUIET_MS = 1000;
/** The longest the autosave waits for a pointer to be released (ms). */
const AUTOSAVE_MAX_WAIT_MS = 10000;

// WHY one chain for all sessions: `encode_unless_blank` copies the canvas
// when it is called, but encodes and stores later (D-034). Every write waits for the
// previous one, so an older image never overwrites a newer one; and a session
// reads its autosave only after the writes before it, so going back to a
// session right after leaving it loads its last image, not an older one.
/** @type {Promise<void>} */
let last_write = Promise.resolve();

// #region Closed without saving (D-074)
const UNSAVED_KEY = "jspaint unsaved drawings";
/** How many of them are remembered. */
const UNSAVED_MAX = 20;
/**
 * The drawings that were left without saving them to a file: their sessions and
 * names, the last one at the end.
 * @returns {Map<string, string>}
 */
function read_unsaved() {
	try {
		return new Map(JSON.parse(localStorage[UNSAVED_KEY] ?? "[]"));
	} catch {
		return new Map();
	}
}
/**
 * @param {string} session_id
 * @param {string | null} name null: it is not one of them (any more)
 */
function note_unsaved(session_id, name) {
	const unsaved = read_unsaved();
	const was_there = unsaved.delete(session_id);
	if (name !== null) {
		unsaved.set(session_id, name);
	} else if (!was_there) {
		return;
	}
	try {
		localStorage[UNSAVED_KEY] = JSON.stringify([...unsaved].slice(-UNSAVED_MAX));
	} catch { /* no storage: nothing to come back to either */ }
}

/**
 * Hands the picture to the Service Worker, which stores it when this page is gone.
 * WHY (D-074): the autosave copies, encodes and stores in turns, and the browser drops
 * all of that with the page. A drawing whose window was closed within a second of the
 * last stroke (more for a big one) came back without that stroke.
 * @param {string} key of the autosave
 * @param {import("./storage.js").AutosavedFile} [file]
 */
function hand_over(key, file) {
	const { controller } = navigator.serviceWorker ?? {};
	if (!controller) {
		return;
	}
	const picture = picture_as_shown(false);
	const { width, height } = picture;
	// (With layers the whole may be blank, all hidden: they tell, unless nothing was ever on them.)
	const message = { key, threshold: get_layers() ? -1 : match_threshold, file, may_be_empty: Boolean(get_layers()) && may_be_empty(current_history_node) };
	try {
		// WHY an ImageBitmap: reading the pixels of a big picture takes longer than the half second the
		// browser gives a page that closes, and the drawing came back without its last stroke.
		const copy = new OffscreenCanvas(width, height);
		copy.getContext("2d").drawImage(picture, 0, 0);
		const bitmap = copy.transferToImageBitmap();
		const layers = layers_to_hand_over();
		const bitmaps = (layers?.list ?? []).map(({ image }) => image).filter((image) => image instanceof ImageBitmap);
		controller.postMessage({ ...message, pixels: bitmap, layers }, [bitmap, ...bitmaps]);
	} catch {
		if (get_layers()) {
			return; // (without its layers it would take the place of the autosave before it, which has them)
		}
		// (Firefox gives no ImageBitmap to another process.)
		const { buffer } = picture.ctx.getImageData(0, 0, width, height).data;
		controller.postMessage({ ...message, width, height, pixels: buffer }, [buffer]);
	}
}
/**
 * Resolves once the Service Worker has stored what it was handed.
 * @returns {Promise<void>}
 */
function handed_over() {
	return new Promise((resolve) => {
		const { controller } = navigator.serviceWorker ?? {};
		if (!controller) {
			resolve();
			return;
		}
		const { port1, port2 } = new MessageChannel();
		// (An older version of the worker, just after an update, does not answer. This one
		// does at once, then again when it is done: a big picture takes seconds.)
		const no_answer = setTimeout(resolve, 1000);
		port1.onmessage = ({ data }) => {
			clearTimeout(no_answer);
			if (data === "stored") {
				resolve();
			}
		};
		controller.postMessage({ stored: "?" }, [port2]);
	});
}
// #endregion

// #region The canvas loses its memory
/**
 * WHY (D-096): the pictures are in the memory of the graphics card. When its driver or the browser's GPU process goes
 * down (a computer that wakes up, Android that takes memory from an app in the background), the canvas and all of the
 * history are blank from one moment to the next, and the next stroke put a nearly blank picture over the good
 * autosave. Nothing is stored from then on, and the app starts again with what the autosave has.
 */
let canvas_is_lost = false;
const CANVAS_LOST_KEY = "jspaint canvas lost";
/** Twice within this time (ms): it would only happen again, e.g. a picture too big for the card. */
const LOST_AGAIN = 30_000;
/** For the browser to get a new canvas ready (ms); it tells, but not always. */
const RESTORED_AFTER = 3000;
main_canvas.addEventListener("contextlost", () => {
	if (canvas_is_lost) {
		return;
	}
	canvas_is_lost = true;
	system_file_handle = null; // (Save would write the blank canvas over the file; the drawing's record keeps the link)
	let last_time = 0;
	try {
		last_time = Number(sessionStorage[CANVAS_LOST_KEY] ?? 0);
		sessionStorage[CANVAS_LOST_KEY] = Date.now();
	} catch { /* no storage: no autosave either */ }
	if (Date.now() - last_time < LOST_AGAIN) {
		showMessageBox({ message: localize("The graphics memory was lost, and the picture with it. Its last autosave is safe. Close other apps, then open it again from File > Manage storage.") });
		return;
	}
	const start_again = () => { location.reload(); };
	main_canvas.addEventListener("contextrestored", start_again, { once: true });
	setTimeout(start_again, RESTORED_AFTER);
});
// #endregion

class LocalSession {
	/**
	 * @param {string} session_id
	 * @param {boolean} [replaces] the canvas has the drawing of another session
	 */
	constructor(session_id, replaces = false) {
		const node_before = current_history_node;
		this.id = session_id;
		const ls_key = `image#${session_id}`;
		log(`Local storage key: ${ls_key}`);

		/**
		 * Whether the canvas shows this session's picture. WHY: a stored one takes a moment to load, and
		 * until then the canvas has the drawing that was open before. Saved now, that one
		 * would take the place of this one, for good (e.g. two quick clicks in File > Recent).
		 */
		const is_fresh = session_id === fresh_id;
		fresh_id = ""; // (left and opened again, it is loaded as any other)
		let has_canvas = is_fresh;
		const has_name = () => ![localize("untitled"), localize("Untitled")].includes(file_name); // (see reset_file)
		/** Whether anybody drew on it or opened something: else it is no drawing to come back to. Once it was, it stays one. */
		let is_drawing = false;
		const check_drawing = () => (is_drawing ||= undos.length > 0 || !saved || Boolean(textbox?.editor.text) || has_name());
		/**
		 * A new canvas nobody drew on. WHY nothing is stored of it: each start left one in Manage Storage for good,
		 * and woke the Worker for it (8 MB) while the app was still starting.
		 */
		const is_untouched = () => !check_drawing() && root_history_node.name === localize("New");
		/** What the autosave says about the drawing besides the picture (D-079). */
		const get_file = () => {
			if (!check_drawing() || !remembers_recent()) {
				return undefined;
			}
			return { name: has_name() ? file_name : "", format: file_format, saved, ...(system_file_handle && { handle: system_file_handle, last_saved: file_info.last_saved }) };
		};

		/**
		 * @param {Promise<Blob | null>} blob_promise - null: nothing to store
		 * @param {ReturnType<typeof encode_layers>} layers_promise
		 */
		const write_snapshot = (blob_promise, layers_promise) => {
			const file = get_file();
			const being_stored = stored;
			// Handled in the chain below, which may attach only after the previous
			// write; without this, an early failure is an "unhandled rejection".
			blob_promise.catch(() => { });
			last_write = last_write
				.then(() => blob_promise)
				.then(async (blob) => {
					if (blob) {
						stored_at = await autosave_store.set(ls_key, blob, file, await layers_promise);
						write_failed = false;
						written = being_stored;
					}
				})
				.catch((error) => {
					write_failed = true;
					if (error?.name === "QuotaExceededError") {
						storage_quota_exceeded();
					} else {
						// e.g. storage is disabled
						// (or there's some other error?)
						// @TODO: show warning with "Don't tell me again" type option
						log("Autosave failed:", error);
					}
				});
			return last_write;
		};
		/**
		 * @param {Blob} source_png - the PNG the canvas was opened from, unchanged since
		 * @param {boolean} last - the session is ending; the canvas is about to get another document
		 * @returns {Promise<Blob | null>}
		 */
		const copy_source_png = (source_png, last) => {
			// WHY a copy of the bytes: IndexedDB reads a File from disk only when
			// it stores it, and fails if the file changed since it was opened.
			// Reading it now either gives the bytes that were opened or fails;
			// then the canvas is encoded, after the blank check that was skipped
			// for the file (a blank canvas must not overwrite a good autosave).
			// WHY a copy on the last save: the file is read asynchronously, and
			// when the session ends, File > New or Open replaces the canvas before
			// the read can fail; the fallback must encode this session's picture,
			// not the next one. drawImage is cheap (no pixel readback), so only the
			// fallback pays for the blank check and the encoding. Within a session
			// a later picture under the same key is fine: it is the newer state.
			const fallback_canvas = picture_as_shown(last);
			return source_png.arrayBuffer().then(
				(bytes) => new Blob([bytes], { type: "image/png" }),
				// (Ended since, for a save before the last: the last one stores it.)
				() => last || !ended ? encode_unless_blank(fallback_canvas, () => last || !ended) : null,
			);
		};

		// WHY coalescing: encoding a big image takes longer than the debounce,
		// so changes during a save are stored by one more save after it.
		let saving = false;
		let save_again = false;
		let ended = false;
		// (From the start: before the stored picture is loaded there is nothing to store.)
		let stored = get_shown();
		/** The same, once it really is in the storage. */
		let written = stored;
		/** `saved` of the autosave that has `written`; 0: none that is known. */
		let stored_at = 0;
		/** Whether the last attempt failed (e.g. a full disk). */
		let write_failed = false;
		const is_stored = (as = stored) => get_shown().every((part, i) => part === as[i]);
		/** Whether the user was asked and does not want to save it: File > Exit. */
		let given_up = false;
		const note = this.note = () => {
			if (has_canvas) {
				note_unsaved(session_id, (saved && !textbox?.editor.text) || given_up ? null : file_name);
			}
		};
		/** The user was asked about saving it: not again at the next start. */
		this.was_asked = () => {
			if (has_canvas) {
				note_unsaved(session_id, null);
			}
		};
		// For other windows: this drawing is open here, until the session or the window ends.
		const until_the_end = /** @type {Promise<void>} */ (new Promise((resolve) => { this.unlock = resolve; }));
		navigator.locks?.request(lock_name(session_id), () => until_the_end).catch(() => { });
		/**
		 * The storage has all of the picture: only what its file is called, and that it was here now.
		 * WHY: a drawing that was left, or opened again, was copied, packed and written once more (a photo: about a
		 * second on an old computer), and the next one from File > Recent waited for that. (Only for these two: any
		 * other save has to look whether the canvas is still there, see handle_data_loss().)
		 */
		const update_stored = () => {
			const file = get_file();
			last_write = last_write.then(() => autosave_store.update(ls_key, stored_at, file)).then((saved_at) => {
				stored_at = saved_at;
			}, (error) => {
				log("The autosave keeps its old name and time:", error);
			});
		};
		// save image to storage
		this.save_image_to_storage_immediately = () => {
			if (!has_canvas || canvas_is_lost || is_untouched()) {
				return;
			}
			stored = get_shown();
			// WHY (D-035): while the current state is a PNG just opened (or restored),
			// the canvas holds exactly that file: it is stored as is, with no
			// full-canvas readback for the blank check and no PNG encoding.
			// (A selection is not in the canvas: see picture_as_shown.)
			const source_png = selection || textbox?.editor.text ? undefined : current_history_node.source_png;
			if (source_png && handle_data_loss(true)) {
				return;
			}
			// The last save has no blank check (below), but it keeps the pause
			// of the recovery window: the backup it protects stays as it is.
			if (ended && $recovery_window && !$recovery_window.closed) {
				return;
			}
			if (saving && !ended) {
				save_again = true;
				return;
			}
			if (ended && !saving && stored_at && is_stored(written)) {
				update_stored();
				return;
			}
			log(`Saving image to storage: ${ls_key}`);
			const last = ended;
			if (!last) {
				note();
			}
			const layers = get_layers();
			const step = current_history_node;
			const layers_promise = encode_layers();
			layers_promise.catch(() => { }); // (write_snapshot() hears of it)
			const blob_promise = source_png ?
				copy_source_png(source_png, last) :
				// (The last save encodes a copy: if the Worker fails, the main
				// thread encodes the same canvas later, when it shows the next one.)
				encode_unless_blank(picture_as_shown(last), () => last || !ended, layers ? -1 : undefined).then(async (blob) => {
					// The blank check now ends after the picture was copied, so the
					// recovery window opens a moment later than upstream's. Not once
					// the session ended: then another session owns the canvas.
					if (ended) {
						return blob;
					}
					// (With layers the whole may be blank, all hidden: they tell, unless nothing was ever on them.)
					let has_data = Boolean(blob);
					if (layers) {
						has_data = (await layers_promise).list.some(({ image }) => image);
						if (has_data) {
							had_something.add(step);
						}
					}
					return handle_data_loss(has_data || (layers && may_be_empty(step))) ? null : blob;
				});
			saving = true; // (after all that could throw: it would stay, and nothing would be saved again)
			write_snapshot(blob_promise, layers_promise).then(() => {
				saving = false;
				if (save_again && !ended) {
					save_again = false;
					this.save_image_to_storage_immediately();
				}
			});
		};
		/** Stores what is not stored yet. @returns {Promise<boolean>} whether the storage really has all of it now */
		this.keep = async () => {
			if (!has_canvas) {
				return false;
			}
			// (More than once: one that is running may be of an older state, and the next one follows it.)
			for (let i = 0; i < 4 && !is_stored(written); i++) {
				this.save_image_to_storage_soon.cancel();
				this.save_image_to_storage_immediately();
				await last_write;
			}
			return is_stored(written);
		};
		// WHY after a quiet moment (D-035 amendment): the blank check and
		// `toBlob` read the whole canvas back (a 3000x2000 picture: ~75 ms and
		// more in Brave). 100 ms after a stroke, as upstream, they froze the
		// next stroke; now they wait until no pointer is down and nothing
		// changed for a second. Hiding or closing the app saves at once.
		// (They run in a Worker now; the wait still keeps the copy and the
		// encoding off the GPU and CPU while drawing.)
		let save_pending = false;
		let waiting_since = 0;
		const save_when_quiet = debounce(() => {
			// (At most AUTOSAVE_MAX_WAIT_MS: a lost pointerup must not stop it.)
			if (!waiting_since) {
				waiting_since = Date.now();
			}
			if (pointer_active && Date.now() - waiting_since < AUTOSAVE_MAX_WAIT_MS) {
				save_when_quiet();
				return;
			}
			waiting_since = 0;
			save_pending = false;
			this.save_image_to_storage_immediately();
		}, AUTOSAVE_QUIET_MS);
		this.save_image_to_storage_soon = Object.assign(() => {
			save_pending = true;
			save_when_quiet();
		}, {
			cancel: () => {
				save_pending = false;
				waiting_since = 0;
				save_when_quiet.cancel();
			},
		});
		this.save_on_hide = () => {
			if (document.visibilityState !== "hidden") {
				return;
			}
			note();
			if (save_pending || !is_stored()) {
				this.save_image_to_storage_soon.cancel();
				this.save_image_to_storage_immediately();
			}
		};
		document.addEventListener("visibilitychange", this.save_on_hide);
		// The window closes (or reloads): what is not written now never will be from here.
		this.save_on_close = () => {
			note();
			if (has_canvas && !canvas_is_lost && !is_untouched() && !is_stored(written) && !($recovery_window && !$recovery_window.closed)) {
				hand_over(ls_key, get_file());
				stored_at = 0; // (if the page stays after all: the Service Worker's is another one)
			}
		};
		window.addEventListener("pagehide", this.save_on_close);
		// The final save of end() takes its snapshot at once, even during a save.
		this.mark_ended = () => {
			ended = true;
		};
		// (A new one has nothing to load: what is stored under its name by now is its own. It asks all the same:
		// where nothing can be stored the user hears about it.)
		(is_fresh ? autosave_store.get(ls_key).then(() => undefined) : last_write.then(handed_over).then(() => autosave_store.get(ls_key))).then((autosave) => {
			if (ended) {
				return;
			}
			if (autosave) {
				const { image, file } = autosave;
				read_image_file(image, async (error, info) => {
					/** @type {import("./layers.js").Layers | null | undefined} undefined: they are damaged, or the interface has none */
					let layers = null;
					if (!error && autosave.layers) {
						const { width, height } = info.image ?? info.image_data;
						layers = await read_layers(autosave.layers, width, height).catch((error) => {
							log("The layers cannot be read:", error);
							return undefined;
						});
						if (get_ui_family() === "win98") { // (by now: another theme can have come meanwhile)
							layers = undefined;
						}
					}
					if (error) {
						has_canvas = true; // (there is nothing to lose, and what is drawn now needs a place)
						show_error_message(localize("Failed to open image from local storage."), error);
					} else if (!ended) {
						open_from_image_info(info, () => {
							if (layers === undefined) {
								// WHY a session of its own: saved here, the picture without its layers would take their place.
								show_session_in_url(generate_session_id(), "replaceState");
								showMessageBox({
									message: localize(get_ui_family() === "win98" ?
										"The classic interface has no layers, so this is a copy with all of them in one picture. The drawing with its layers is in File > Manage Storage." :
										"The layers of this drawing cannot be read, so this is a copy with all of them in one picture. The drawing itself was not changed."),
								});
								return;
							}
							if (layers) {
								restore_layers(layers);
							}
							has_canvas = true;
							stored = written = get_shown();
							stored_at = autosave.saved;
							const unsaved_name = read_unsaved().get(session_id);
							if (file) {
								is_drawing = true;
								file_name = file.name || file_name;
								file_format = file.format;
								system_file_handle = file.handle ?? null; // (Save writes there, and the browser asks first)
								file_info.last_saved = file.last_saved ?? null;
							} else if (unsaved_name !== undefined) {
								// (Its format is not known: the autosave is a PNG, whatever it was.)
								file_name = unsaved_name.replace(/\.[^.]+$/, "");
							}
							// It still is in no file, or the file has not all of it.
							saved = unsaved_name === undefined && file?.saved !== false;
							update_title();
							if (session_id === reopened_id) {
								// Now it is the last one that was open.
								note();
								update_stored();
							}
						}, null, true, true);
					}
				});
			} else {
				// Nothing is stored. (The save: for what was drawn before the storage answered.)
				if (replaces && !is_fresh && current_history_node === node_before) {
					// WHY: the browser's Back to a drawing nobody drew on, which is not stored. The one that was open would stay
					// here under this name, too, as saved.
					reset_document();
					$G.triggerHandler("view-reset");
				}
				has_canvas = true;
				this.save_image_to_storage_soon();
			}
		}, (error) => {
			has_canvas = true;
			if (localStorageAvailable) {
				show_error_message(localize("Failed to retrieve image from local storage."), error);
			} else {
				// @TODO: DRY with storage manager message
				showMessageBox({
					message: localize("Please enable local storage in your browser's settings for local backup. It may be called Cookies, Storage, or Site Data."),
				});
			}
		});
		$G.on("session-update.session-hook", () => {
			given_up = false;
			this.save_image_to_storage_soon();
		});
		// WHY: the picture is stored already, or soon. Its name was not, and after a reload the drawing was "Untitled" and not saved.
		$G.on("file-saved.session-hook", () => {
			last_write.then(() => {
				if (ended) {
					return; // (that stored it)
				}
				if (stored_at && is_stored(written)) {
					update_stored();
				} else {
					this.save_image_to_storage_soon();
				}
			});
		});
		$G.on("storage-freed.session-hook", (_event, key) => {
			if (key === ls_key) {
				stored_at = 0; // (removed in Manage Storage: left, it is stored again as a whole)
			}
			if (write_failed) {
				this.save_image_to_storage_soon();
			}
		});
		$G.on("changes-discarded.session-hook", () => {
			given_up = true;
		});
		// WHY: a selection that is moved, nudged or scaled goes on in the same state of the
		// history, so no "session-update" tells about it. (One for every move would make the
		// Just UI draw its whole view again each time.)
		$G.on("pointerup.session-hook keyup.session-hook", () => {
			if (!is_stored()) {
				this.save_image_to_storage_soon();
			}
		});
	}
	end() {
		// Skip debounce and save immediately
		this.save_image_to_storage_soon.cancel();
		this.mark_ended();
		this.save_image_to_storage_immediately();
		// Remove session-related hooks
		$G.off(".session-hook");
		document.removeEventListener("visibilitychange", this.save_on_hide);
		window.removeEventListener("pagehide", this.save_on_close);
		this.unlock();
	}
}
/** @param {string} session_id */
const lock_name = (session_id) => `drawing ${session_id}`;


// Handle the starting, switching, and ending of sessions from the location.hash

let current_session;
const end_current_session = () => {
	if (current_session) {
		log("Ending current session");
		current_session.end();
		current_session = null;
		$recovery_window?.close(); // (it was about that picture)
	}
};
/** The last one made here: nothing is stored for it, the canvas is its own from the start. */
let fresh_id = "";
const generate_session_id = () => {
	fresh_id = (Math.random() * (2 ** 32)).toString(16).replace(".", "");
	return fresh_id;
};
/**
 * Puts the session in the URL, in place of whatever a link had there.
 * @param {string} session_id
 * @param {"pushState" | "replaceState"} method of the browser's history
 */
const show_session_in_url = (session_id, method) => {
	const new_hash = `local:${session_id}`;
	try {
		// can fail when running from file: protocol
		history[method](null, "", `${location.origin}${location.pathname}#${new_hash}`);
	} catch (_error) {
		location.hash = new_hash;
	}
	$G.triggerHandler("change-url-params");
};
const update_session_from_location_hash = () => {
	// R01/R02: only local sessions remain. An old multi-user link (#session:...)
	// no longer matches, so it falls through to a new local session below.
	const session_id = location.hash.match(/^#?(?:.*,)?local:(.*)$/i)?.[1];
	// At least one 'alphanumeric-esque' character; an empty or malformed ID (a
	// mangled link) gets a new session like no ID at all. (It used to get
	// none, so nothing was autosaved: D-049.)
	if (session_id?.match(/[-0-9A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02af\u1d00-\u1d25\u1d62-\u1d65\u1d6b-\u1d77\u1d79-\u1d9a\u1e00-\u1eff\u2090-\u2094\u2184-\u2184\u2488-\u2490\u271d-\u271d\u2c60-\u2c7c\u2c7e-\u2c7f\ua722-\ua76f\ua771-\ua787\ua78b-\ua78c\ua7fb-\ua7ff\ufb00-\ufb06]+/)) {
		if (current_session && current_session.id === session_id) {
			log("Hash changed but the session ID is the same");
		} else {
			// @TODO: Ask if you want to save before starting a new session
			const replaces = Boolean(current_session);
			if (current_session) {
				current_session.note();
				deselect();
				cancel();
				end_current_session();
				saved = true; // (its autosave has it, and it is remembered as not saved)
			}
			log(`Starting a new LocalSession, ID: ${session_id}`);
			current_session = new LocalSession(session_id, replaces);
		}
	} else {
		log("No valid session ID in hash");
		const old_hash = location.hash;
		end_current_session();
		show_session_in_url(generate_session_id(), "replaceState");
		log("After replaceState:", location.hash);
		if (old_hash === location.hash) {
			// e.g. on Wayback Machine
			show_error_message(localize("Autosave is disabled. Failed to update URL to start session."));
		} else {
			update_session_from_location_hash();
		}
	}
};

$G.on("hashchange popstate change-url-params", (e) => {
	log(e.type, location.hash);
	update_session_from_location_hash();
});

const new_local_session = () => {
	// (File > New and Open have asked about saving: not again at the next start.)
	current_session?.was_asked();
	$unsaved_question?.close();
	end_current_session();
	log("Changing URL to start new session...");
	show_session_in_url(generate_session_id(), "pushState");
};

/** @type {OSGUI$Window | null} */
let $unsaved_question = null;
/** Whether the app was started for a new picture, not for one in the address (a reload, a link). */
const started_new = !/local:./.test(location.hash);
/**
 * Whether another window has the drawing open. (One that is just closing lets go in a moment.)
 * @param {string} session_id
 */
const is_open_elsewhere = async (session_id) => {
	try {
		await navigator.locks.request(lock_name(session_id), { signal: AbortSignal.timeout(500) }, () => { });
		return false;
	} catch {
		return true; // (also without Web Locks: better no question than one drawing in two windows)
	}
};
/**
 * At the start: asks about the last drawing whose window was closed without saving it to
 * a file (D-074). WHY then: a page that is being closed can only show the browser's own
 * question. "Start fresh" deletes nothing: the drawing stays in File > Manage Storage.
 * @returns {Promise<boolean>} whether it asked; once that is answered
 */
async function ask_about_unsaved() {
	if (!started_new || !asks_about_unsaved()) {
		return false;
	}
	await handed_over();
	for (const [session_id, name] of [...read_unsaved()].reverse()) {
		if (await is_open_elsewhere(session_id)) {
			continue;
		}
		if (!await autosave_store.get(`image#${session_id}`).catch(() => null)) {
			note_unsaved(session_id, null); // (removed in Manage Storage)
			continue;
		}
		if (sessionStorage.getItem("launch file opened") || undos.length || !saved) {
			return false; // (a file was opened with the app, or somebody is drawing already: at the next start)
		}
		const just = get_ui_family() === "just";
		const { promise, $window } = showMessageBox({
			title: just ? localize("Do you want to open your last drawing?") : undefined,
			message: localize(just ? "\"%1\" was closed without saving." : "%1 was closed without saving.\nDo you want to open it?", name),
			buttons: [
				{ label: localize("Open"), value: "open", default: true },
				{ label: localize("Start fresh"), value: "new" },
			],
			windowOptions: just ? { innerWidth: 460 } : {}, // (for the title in one line)
		});
		$unsaved_question = $window;
		const answer = await promise;
		$unsaved_question = null;
		if (answer === "new") {
			note_unsaved(session_id, null);
		} else if (answer === "open" && await is_open_elsewhere(session_id)) {
			showMessageBox({ message: localize("This drawing is open in another window.") });
		} else if (answer === "open") {
			// (Asks only if something was drawn while the question was there.)
			are_you_sure(() => {
				deselect(); // (text in an open box was asked about, too)
				cancel();
				current_session?.was_asked();
				end_current_session();
				saved = true; // (what was drawn meanwhile was dealt with)
				show_session_in_url(session_id, "replaceState");
			});
		}
		return true; // (closed with Escape: asked again at the next start)
	}
	return false;
}

/** How many drawings File > Recent has. */
const RECENT_MAX = 10;
/**
 * @typedef {import("./storage.js").Autosave & { id: string }} RecentDrawing
 */
/**
 * The last drawings that were open here, the newest first, for File > Recent and the History window
 * (D-079); without those that are open now, in this window or another one.
 * @returns {Promise<RecentDrawing[]>}
 */
async function get_recent_drawings() {
	const since = recent_since();
	if (since === Infinity) {
		return [];
	}
	await last_write; // (the drawing that was just left)
	const [entries, locks] = await Promise.all([autosave_store.entries(), navigator.locks?.query()]);
	const open = new Set(locks?.held.map(({ name }) => name));
	const files = new Set();
	/** @type {RecentDrawing[]} */
	const drawings = [];
	for (const [key, autosave] of entries) {
		const id = key.replace("image#", "");
		if (!autosave.file || autosave.saved < since || id === current_session?.id || open.has(lock_name(id))) {
			continue;
		}
		// Every time a file is opened it gets an autosave of its own: the last one is enough,
		// unless it was changed.
		const { name } = autosave.file;
		const file = `${autosave.image.size} ${name} ${Boolean(autosave.layers)}`; // (one with layers is another drawing than its flattened copy)
		if (name && files.has(file)) {
			continue;
		}
		files.add(file);
		drawings.push({ id, ...autosave });
		if (drawings.length === RECENT_MAX) {
			break;
		}
	}
	return drawings;
}
/** The drawing that was opened with open_drawing(). */
let reopened_id = "";
/** Whether open_drawing() is looking whether it can. */
let is_checking = false;
/**
 * Opens a drawing from its autosave, in place of the one that is open.
 * @param {string} session_id
 */
async function open_drawing(session_id) {
	if (is_checking || session_id === current_session?.id) {
		return; // (a double click)
	}
	is_checking = true;
	// What could change since the list was made. (One drawing in two windows would overwrite itself.)
	const problem = await is_open_elsewhere(session_id) ? "This drawing is open in another window." :
		!await autosave_store.get(`image#${session_id}`).catch(() => null) ? "This drawing was removed in Manage storage." : "";
	is_checking = false;
	if (problem) {
		showMessageBox({ message: localize(problem) });
		return;
	}
	are_you_sure(() => {
		deselect();
		cancel();
		current_session?.was_asked(); // (as new_local_session)
		$unsaved_question?.close();
		end_current_session();
		saved = true; // (that was asked)
		reopened_id = session_id;
		show_session_in_url(session_id, "pushState");
	});
}

// @TODO: Session GUI
// @TODO: Indicate when the session ID is invalid
// @TODO: Indicate when the session switches

// @TODO: Indicate when there is no session!
// Probably in app.js so as to handle the possibility of sessions.js failing to load.

log("Initializing with location hash:", location.hash);
update_session_from_location_hash();

/** Stores the open drawing now. @returns {Promise<boolean>} whether the storage really has all of it: no full disk, no blocked site data */
const keep_drawing = async () => Boolean(await current_session?.keep());

export { ask_about_unsaved, encode_unless_blank, get_recent_drawings, keep_drawing, new_local_session, open_drawing, picture_as_shown };
// Temporary globals until all dependent code is converted to ES Modules
window.new_local_session = new_local_session; // used by functions.js

