// Dev-only: a monkey. It plays with the Just interface like a very restless user - real mouse and keys,
// chosen at random - and looks after every action whether the app is still in order (monkey.problems()).
//
//   node scripts/monkey.mjs                      about a minute; the seed is printed, another one each time
//   node scripts/monkey.mjs --seed=1234          the same actions again, with the same theme, language, zoom...
//   node scripts/monkey.mjs --zoom=1.3 --scale=1.25 --theme=just-dark.css --language=pl --transparent=yes
//   node scripts/monkey.mjs --runs=10            ten seeds, one after another
//   node scripts/monkey.mjs --phone=yes          with fingers, one or two, on the screen of a phone (D-090)
//   node scripts/monkey.mjs --replay=captures/monkey/1234.json              the actions of a run that failed
//   node scripts/monkey.mjs ... --verbose        prints every action, and what is open after it
//   node scripts/monkey.mjs old=/tmp/v200/app --replay=captures/monkey/1234.json     has an older version it too?
//
// When something is wrong it leaves out actions for as long as it still happens, prints the few that
// are left and keeps them as a file for --replay. --ignore="a word" goes on after a problem that is known.
/* global $canvas_area, $G, button, canvas_handles, current_history_node, history_node_to_cancel_to, magnification, main_canvas, pointer_active, pointer_over_canvas, pointers, redos, root_history_node, selected_tool, selected_tools, selection, textbox, transparency, undos */
/* global airbrush_size, brush_size, eraser_size, pencil_size, stroke_size, monkey */
/* eslint @stylistic/object-property-newline: "off" -- (the tables read better in rows) */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch, open_app, read_args, serve } from "./bench/common.mjs";

const { variants, options } = read_args({
	seed: 0, runs: 1, seconds: 45, actions: 400, shrink: 60, port: 8870,
	theme: "", language: "", zoom: 0, scale: 0, transparent: "", phone: "", layers: "", // (chosen by the seed, unless given here)
	replay: "", ignore: "", out: "captures/monkey", verbose: "",
});

/**
 * A place for the mouse: a part of the picture that is in view ([0.5, 0.5]: its middle; less than 0 or
 * more than 1: beside it), so many pixels from where the button went down, or an element (the
 * `i`-th one that can be seen; `part`: where in it).
 * @typedef {[x: number, y: number] | { by: [number, number] } | { of: string, i?: number, part?: [number, number] }} Place
 */
/** What the user does, with everything that was random about it. @typedef {[name: string, args: Record<string, any>]} Action */
/** @typedef {{ name: string, details: string }} Problem */

// #region In the page
/** Runs in the page before the app: `monkey`, what the rest of this file asks it. */
function page_side() {
	const monkey = /** @type {any} */ (window).monkey = {};

	/** The app's own functions, once it is there. */
	let app;
	/** How the picture looked at each step of the history. @type {Map<object, HTMLCanvasElement>} */
	const truth = new Map();
	const copy_of = (canvas) => {
		const copy = document.createElement("canvas");
		copy.width = canvas.width;
		copy.height = canvas.height;
		copy.getContext("2d").drawImage(canvas, 0, 0);
		return copy;
	};
	/** With layers: of each, by its place, and of all together. @type {Map<object, HTMLCanvasElement[]>} */
	const layers_truth = new Map();
	const layer_pictures = (node) => (node.layers?.list ?? []).map(({ picture }) => {
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		ctx.copy = (image) => { canvas.width = image.width; canvas.height = image.height; ctx.drawImage(image, 0, 0); };
		ctx.disable_image_smoothing = () => { };
		app.draw_snapshot(ctx, picture);
		return canvas;
	});
	const keep_truth = () => {
		truth.set(current_history_node, copy_of(whole_of_layers()));
		layers_truth.set(current_history_node, layer_pictures(current_history_node));
	};
	/** The layers of a step (D-094), as they were: [snapshot, hidden], and what the whole picture looked like. */
	const whole_of_layers = () => app.whole_canvas?.() ?? main_canvas;
	const picture_of = (node) => {
		const canvas = document.createElement("canvas");
		const ctx = canvas.getContext("2d");
		ctx.copy = (image) => {
			canvas.width = image.width;
			canvas.height = image.height;
			ctx.drawImage(image, 0, 0);
		};
		ctx.disable_image_smoothing = () => { };
		app.draw_snapshot(ctx, node.picture);
		return canvas;
	};

	monkey.begin = async () => {
		const optional = (path) => import(path).catch(() => ({})); // (an older version has fewer modules)
		const [snapshots, tools, shapes, layers] = [await optional("/src/picture-snapshots.js"), await optional("/src/tools.js"), await optional("/src/just/just-shapes.js"), await optional("/src/layers.js")];
		app = { ...snapshots, ...layers, tools: [...tools.tools, ...(shapes.path_shapes ?? []).map(({ tool }) => tool)] };
		keep_truth();
		$G.on("history-update", keep_truth);
	};

	// #region Listeners on the window and the document, also the browser's own
	const native = new Map();
	for (const target of [window, document]) {
		const { addEventListener, removeEventListener } = target;
		const key_of = (type, options) => `${target === window ? "window" : "document"} ${type}${(options?.capture ?? options) === true ? " (capture)" : ""}`;
		target.addEventListener = function (type, listener, options) {
			const key = key_of(type, options);
			native.set(key, (native.get(key) ?? new Set()).add(listener));
			if (options?.once) {
				addEventListener.call(target, type, () => { native.get(key).delete(listener); }, options);
			}
			options?.signal?.addEventListener("abort", () => { native.get(key).delete(listener); });
			addEventListener.call(target, type, listener, options);
		};
		target.removeEventListener = function (type, listener, options) {
			native.get(key_of(type, options))?.delete(listener);
			removeEventListener.call(target, type, listener, options);
		};
	}
	/** How many there are of each. */
	monkey.listeners = () => {
		const counts = Object.fromEntries([...native].map(([key, listeners]) => [key, listeners.size]));
		for (const [name, target] of [["window", window], ["document", document]]) {
			for (const [type, handlers] of Object.entries($._data(target, "events") ?? {})) {
				counts[`${name} ${type} (jQuery)`] = handlers.length;
			}
		}
		return counts;
	};
	// #endregion

	// #region Where things are
	const is_seen = (element) => element.checkVisibility({ visibilityProperty: true }) && !element.disabled;
	/** The canvas area without its scroll bars, and the part of the picture in it. */
	const view = () => {
		const [area] = $canvas_area;
		const box = area.getBoundingClientRect();
		const picture = main_canvas.getBoundingClientRect();
		const left = box.left + area.clientLeft;
		const top = box.top + area.clientTop;
		const right = left + area.clientWidth;
		const bottom = top + area.clientHeight;
		return { left, top, right, bottom, picture: {
			left: Math.max(left, picture.left), top: Math.max(top, picture.top), right: Math.min(right, picture.right), bottom: Math.min(bottom, picture.bottom),
		} };
	};
	/** The button of the folded group (a phone, a narrow window) that something is in. */
	monkey.group_of = ({ of, i = 0 }) => {
		const all = [...document.querySelectorAll(of)];
		return all[i % all.length]?.closest(".just-group")?.className.match(/just-group-\w+/)?.[0];
	};
	monkey.find = (place) => {
		if (Array.isArray(place)) {
			const { left, top, right, bottom, picture } = view();
			const within = (value, from, to) => Math.max(from + 1, Math.min(value, to - 1));
			return {
				x: within(picture.left + place[0] * (picture.right - picture.left), left, right),
				y: within(picture.top + place[1] * (picture.bottom - picture.top), top, bottom),
			};
		}
		const elements = [...document.querySelectorAll(place.of)].filter(is_seen);
		const element = elements[(place.i ?? 0) % elements.length];
		if (!element) {
			return null;
		}
		const on_canvas = element.closest(".canvas-area");
		if (!on_canvas) {
			element.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
		const { x, y, width, height } = element.getBoundingClientRect();
		const [across, down] = place.part ?? [0.5, 0.5];
		const point = { x: x + width * across, y: y + height * down };
		// (Something can lie over a button, e.g. a window. On the picture that is as it is.)
		return on_canvas || element.contains(document.elementFromPoint(point.x, point.y)) ? point : null;
	};
	// #endregion

	/** What the next action depends on. */
	monkey.state = () => ({
		is_just: document.documentElement.dataset.uiFamily === "just",
		tool: selected_tool.id,
		object: selection ? "selection" : textbox ? "textbox" : document.querySelector(".open-shape") ? "shape" : "",
		is_unfinished: Boolean(selected_tool.draw_points && selected_tool.points.length),
		size: [main_canvas.width, main_canvas.height],
		selection_size: selection ? [selection.width, selection.height] : [0, 0],
		over: [".window:not(.thumbnail-window, .just-history, .tool-window)", "dialog[open]", ".just-settings:not([hidden])", ".menu-popup", ".just-flyout:not([hidden])"]
			.find((selector) => [...document.querySelectorAll(selector)].some(is_seen)) ?? "",
		has_history: Boolean(document.querySelector(".just-history")),
		layers: current_history_node.layers?.list.length ?? 0,
		has_panel: Boolean(document.querySelector(".just-layers")?.checkVisibility()),
	});

	// #region Whether everything is in order
	/** How many pixels differ by more than Brave's noise (D-035); Infinity: another size. */
	const count_differences = (a, b) => {
		if (a.width !== b.width || a.height !== b.height) {
			return Infinity;
		}
		const [p, q] = [a, b].map((canvas) => copy_of(canvas).getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data);
		let count = 0;
		for (let i = 0; i < p.length; i += 4) {
			const [alpha, other_alpha] = [p[i + 3], q[i + 3]];
			// (A color hardly shows where the picture is nearly see-through: as much of it as there is.)
			if (Math.abs(alpha - other_alpha) > 2 || [0, 1, 2].some((k) => Math.abs(p[i + k] * alpha - q[i + k] * other_alpha) > 3 * 255)) {
				count++;
			}
		}
		return count;
	};
	/** Whether the canvas shows the current step as it was when it was made. */
	monkey.compare_with_truth = () => {
		const before = truth.get(current_history_node);
		const count = before ? count_differences(before, whole_of_layers()) : 0;
		const layers = layer_pictures(current_history_node);
		const wrong_layer = layers.findIndex((canvas, i) => count_differences(canvas, layers_truth.get(current_history_node)[i]));
		if (wrong_layer >= 0) {
			return { name: "a layer is not as it was", details: `"${current_history_node.name}", layer ${wrong_layer + 1} of ${layers.length}` };
		}
		return count ? { name: "a step is not as it was", details: `"${current_history_node.name}", ${count} pixels` } : null;
	};
	monkey.steps_left = () => ({ undo: undos.length, redo: redos.length });
	/** For the message, when a key did nothing. */
	monkey.get_focus = () => document.activeElement.outerHTML.replace(/>.*/s, ">").slice(0, 200);
	monkey.is_at_start = () => current_history_node === root_history_node;
	monkey.mark_step = () => { monkey.marked = current_history_node; };
	monkey.is_at_mark = () => current_history_node === monkey.marked;

	monkey.problems = () => {
		/** @type {{ name: string, details: string }[]} */
		const problems = [];
		const wrong = (name, details = "") => { problems.push({ name, details: String(details) }); };
		const is_just = document.documentElement.dataset.uiFamily === "just";
		const all = (selector) => [...document.querySelectorAll(selector)];

		// The picture and its history.
		const count = count_differences(picture_of(current_history_node), main_canvas);
		if (count && selection?.place) {
			// (What a transparent selection leaves out shows under it as long as nothing happens to it, and
			// follows the color that is chosen: D-084. The step has it right again once the selection is put down.)
		} else if (count) {
			wrong("the history has another picture than the canvas", `"${current_history_node.name}", ${count} pixels`);
		} else {
			keep_truth(); // (an open shape changes its step)
		}
		if ((undos.at(-1) ?? null) !== current_history_node.parent) {
			wrong("Undo does not lead to the step before");
		}
		if (redos.length && redos.at(-1).parent !== current_history_node) {
			wrong("Redo does not lead to a step after this one");
		}

		// The layers: the flattened picture is what they make together, however it was brought up to date.
		const { layers } = current_history_node;
		if (layers) {
			if (layers.list[layers.active]?.picture !== current_history_node.picture) {
				wrong("the step has another picture than its active layer");
			}
			if (layers.list.some(({ picture }) => picture.width !== main_canvas.width || picture.height !== main_canvas.height)) {
				wrong("a layer has another size than the picture");
			}
			const made = document.createElement("canvas");
			[made.width, made.height] = [main_canvas.width, main_canvas.height];
			app.draw_layers(made.getContext("2d"), { x1: 0, y1: 0, x2: made.width, y2: made.height });
			const off = count_differences(made, whole_of_layers());
			if (off) {
				wrong("the flattened picture is not what the layers make", `"${current_history_node.name}", ${off} pixels`);
			}
			const tiles = all(".just-layer:not(.just-layer-background)").length;
			if (is_just && document.querySelector(".just-layers")?.checkVisibility() && tiles !== layers.list.length) {
				wrong("the panel has another number of layers", `${tiles}, not ${layers.list.length}`);
			}
		}

		// The objects on the canvas.
		const shape = document.querySelector(".open-shape");
		const count_objects = Number(Boolean(selection)) + Number(Boolean(textbox)) + Number(Boolean(shape));
		if (count_objects > 1) {
			wrong("more than one open object", `selection ${Boolean(selection)}, text box ${Boolean(textbox)}, shape ${Boolean(shape)}`);
		}
		for (const [name, object] of Object.entries({ selection, textbox })) {
			const elements = all(`.on-canvas-object.${name}`);
			if (elements.length !== (object ? 1 : 0) || (object && elements[0] !== object.$el[0])) {
				wrong(`${name}: elements and object do not match`, elements.length);
			}
		}
		if (all(".open-shape").length > 1) {
			wrong("more than one open shape");
		}
		if (shape && current_history_node.name !== selected_tool.name) {
			wrong("an open shape without its step in the history", `the step is "${current_history_node.name}"`);
		}
		if (all(".on-canvas-object").length > count_objects + 1) { // (and the helper layer)
			wrong("an element on the canvas without its object", all(".on-canvas-object").map((element) => element.className).join(", "));
		}
		for (const [name, elements] of Object.entries({
			"a dashed frame of a resize is left": all(".resize-ghost"),
			"a turned frame without a turned selection": all(".turned-frame").filter((element) => !element.matches(".selection.turned > *")),
			"a round handle without an object": all(".turning-handle").filter((element) => !element.closest(".selection, .open-shape, .textbox")),
			"something still turns": all(".turning"),
			"more than one round handle": all(".turning-handle").filter(is_seen).slice(1),
		})) {
			if (elements.length) {
				wrong(name, elements.map((element) => element.parentElement.className).join(", "));
			}
		}
		const box = main_canvas.getBoundingClientRect();
		const cached = window.canvas_bounding_client_rect;
		if (["left", "top", "width", "height"].some((key) => Math.abs(box[key] - cached[key]) > 0.6)) {
			wrong("the canvas is not where the app thinks", JSON.stringify([box, cached]));
		}
		if (Math.abs(box.width - main_canvas.width * magnification) > 1 || Math.abs(box.height - main_canvas.height * magnification) > 1) {
			wrong("the canvas is not shown at the zoom", `${box.width} x ${box.height}, ${main_canvas.width} x ${main_canvas.height} at ${magnification}`);
		}
		for (const object of [selection, textbox].filter(Boolean)) {
			const { x, y, width, height } = object.get_area?.() ?? object; // (an older version has none)
			const place = object.$el[0].getBoundingClientRect();
			const off = [place.left - box.left - x * magnification, place.top - box.top - y * magnification, place.width - width * magnification, place.height - height * magnification];
			// (Of what is turned get_area() has whole pixels.)
			if (off.some((value) => Math.abs(value) > (object.angle ? 2 * magnification : 0) + 1.5)) {
				wrong("an object is not shown where it is", off.map((value) => value.toFixed(1)));
			}
		}
		const handles_hidden = canvas_handles.handles[0].style.opacity === "0";
		if (handles_hidden !== count_objects > 0) {
			wrong(handles_hidden ? "the canvas has lost its handles" : "the canvas has handles next to an object");
		}

		// The mouse button is up.
		if (pointer_active || button !== undefined || pointers.length || history_node_to_cancel_to) {
			wrong("the app thinks that a mouse button is down", JSON.stringify({ pointer_active, button, pointers: pointers.length, history_node_to_cancel_to: Boolean(history_node_to_cancel_to) }));
		}
		if (document.body.classList.contains("cursor-bully") || document.body.style.cursor) {
			wrong("the cursor of a handle stays", document.body.style.cursor);
		}
		for (const tool of app.tools) {
			const is_unfinished = tool === selected_tool && tool.draw_points; // (a curve or polygon: it takes more than one press)
			const kept = [
				...["shape_canvas", "mask_canvas"].filter((key) => tool[key]),
				...(tool.shape_points?.length ? ["shape_points"] : []),
				...(tool.points?.length && !is_unfinished && tool.id !== "TOOL_FREE_FORM_SELECT" ? ["points"] : []),
			];
			if (kept.length) {
				wrong("a tool keeps what it drew with", `${tool.id}: ${kept.join(", ")}`);
			}
		}

		// The interface.
		const focused = document.activeElement;
		if (focused && focused !== document.body && !focused.checkVisibility()) {
			wrong("the focus is in something that is not there", focused.outerHTML.slice(0, 200));
		}
		if (is_just) {
			const size = document.querySelectorAll(".just-status-bar > .just-status-field")[0]?.textContent;
			if (size !== `${main_canvas.width} × ${main_canvas.height}px`) {
				wrong("the status bar shows another size", `${size}, not ${main_canvas.width} × ${main_canvas.height}px`);
			}
			const flyouts = all(".just-flyout:not([hidden])").length;
			if (flyouts !== all(".just-open").length || flyouts > 1) {
				wrong("a list is open without its button", `${flyouts}, ${all(".just-open").length}`);
			}
			if (pointer_over_canvas && !document.querySelector(".just-tooltip")?.hidden && document.querySelector(".just-tooltip")) {
				wrong("a tooltip stays", document.querySelector(".just-tooltip").textContent);
			}
			if (!document.querySelector(".just-size-preview").hidden) {
				wrong("the size preview stays");
			}
			const pressed = all(".just-tools-grid button, .just-shape, .just-split-main").filter((element) => element.getAttribute("aria-pressed") === "true");
			if (selected_tools.length === 1 && pressed.length !== 1) {
				wrong("the toolbar shows another number of tools than one", `${pressed.length}, ${selected_tool.id}`);
			}
			const [undo_button, redo_button] = ["Z", "Y"].map((key) => document.querySelector(`.just-menu-row [aria-keyshortcuts="Control+${key}"]`));
			if (!textbox && (undo_button.disabled === undos.length > 0 || redo_button.disabled === redos.length > 0)) {
				wrong("the Undo or Redo button is wrong", `${undos.length}, ${redos.length}`);
			}
			const sizes = { TOOL_PENCIL: pencil_size, TOOL_BRUSH: brush_size, TOOL_AIRBRUSH: airbrush_size, TOOL_ERASER: eraser_size };
			const tool_size = sizes[selected_tool.id] ?? (selected_tool.shape || selected_tool.draw_points ? stroke_size : null);
			const slider = document.querySelector(".just-side .just-slider");
			if (tool_size && slider.checkVisibility() && slider.getAttribute("aria-valuetext") !== `${tool_size}px`) {
				wrong("the size slider shows another size", `${slider.getAttribute("aria-valuetext")}, not ${tool_size}px`);
			}
		}
		return problems;
	};
	// #endregion

	// #region What the screen shows
	/** What lies on the picture and does not belong to it. */
	const over_picture = ".handle, .grab-region, .turning-handle, .turned-frame, .selection-outline, .just-gridlines";
	const hiding = new CSSStyleSheet();
	hiding.replaceSync(`${over_picture} { visibility: hidden !important; } .on-canvas-object::after { display: none !important; }`);
	/** Hides that, and tells which part of the window has the picture; null: none, or something lies over all of it. */
	monkey.show_only_picture = (on) => {
		document.adoptedStyleSheets = on ? [hiding] : [];
		const { left, top, right, bottom } = view().picture;
		const clip = { x: Math.ceil(left), y: Math.ceil(top), width: Math.floor(right) - Math.ceil(left), height: Math.floor(bottom) - Math.ceil(top) };
		return clip.width < 8 || clip.height < 8 || document.fullscreenElement || document.querySelector("dialog[open], .just-settings:not([hidden])") ? null : clip; // (View > Full screen: a page of its own)
	};
	/** The side of the squares (device px) whose mean colors are compared. */
	const SQUARE = 8;
	monkey.compare_screen = async (png, clip) => {
		const shown = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
		const canvas = document.createElement("canvas");
		canvas.width = shown.width;
		canvas.height = shown.height;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		ctx.drawImage(shown, 0, 0);
		const screen = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		const box = main_canvas.getBoundingClientRect();
		ctx.scale(devicePixelRatio, devicePixelRatio);
		ctx.translate(box.left - clip.x, box.top - clip.y);
		ctx.scale(magnification, magnification);
		ctx.imageSmoothingEnabled = magnification * devicePixelRatio < 1;
		ctx.imageSmoothingQuality = "high";
		if (current_history_node.layers) {
			app.draw_layers(ctx, { x1: 0, y1: 0, x2: main_canvas.width, y2: main_canvas.height }, (ctx) => { selection?.draw_on(ctx); });
		} else {
			ctx.drawImage(main_canvas, 0, 0);
			if (selection) {
				ctx.drawImage(selection.canvas, selection.x, selection.y);
			}
		}
		const wanted = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
		// (Windows, the sliders, the text that is being typed.)
		const covered = [...document.querySelectorAll(".window, .just-side, .just-layers, .just-layer-bar, .just-text-bar, .just-flyout, .menu-popup, .just-tooltip, .textbox")].filter(is_seen)
			.map((element) => element.getBoundingClientRect());
		let count = 0;
		let first = "";
		for (let y = 0; y + SQUARE <= canvas.height; y += SQUARE) {
			for (let x = 0; x + SQUARE <= canvas.width; x += SQUARE) {
				const sums = [0, 0, 0, 0, 0, 0, 0];
				for (let row = y; row < y + SQUARE; row++) {
					for (let i = (row * canvas.width + x) * 4; i < (row * canvas.width + x + SQUARE) * 4; i += 4) {
						for (let k = 0; k < 3; k++) {
							sums[k] += screen[i + k];
							sums[k + 3] += wanted[i + k];
						}
						sums[6] += wanted[i + 3];
					}
				}
				const off = [0, 1, 2].map((k) => (sums[k] - sums[k + 3]) / SQUARE ** 2);
				const [left, top] = [clip.x + x / devicePixelRatio, clip.y + y / devicePixelRatio];
				const reach = SQUARE / devicePixelRatio + 12; // (their shadows too)
				// (64 of 255: a slanting edge that lies one pixel of the screen further, at a scale of 125 %.)
				if (off.some((value) => Math.abs(value) > 64) && sums[6] > 254 * SQUARE ** 2 && // (not the checkerboard)
					!covered.some((rect) => left + reach > rect.left && left - 12 < rect.right && top + reach > rect.top && top - 12 < rect.bottom)) {
					count++;
					first ||= `the first one at ${Math.round((left - box.left) / magnification)},${Math.round((top - box.top) / magnification)} on the picture: ${off.map(Math.round)}`;
				}
			}
		}
		return count > 1 ? { name: "the screen shows another picture than the canvas has", details: `${count} squares of ${SQUARE} px, ${first}` } : null;
	};
	// #endregion

	/** The autosave: the picture with the selection on it. */
	const as_shown = () => {
		if (current_history_node.layers) {
			const picture = document.createElement("canvas");
			[picture.width, picture.height] = [main_canvas.width, main_canvas.height];
			app.draw_layers(picture.getContext("2d"), { x1: 0, y1: 0, x2: picture.width, y2: picture.height }, (ctx) => {
				selection?.draw_on(ctx);
				if (textbox?.editor.text) { textbox.draw_on(ctx); }
			});
			return picture;
		}
		const picture = copy_of(main_canvas);
		if (selection) {
			picture.getContext("2d").drawImage(selection.canvas, selection.x, selection.y);
		}
		if (textbox?.editor.text) {
			textbox.draw_on(picture.getContext("2d"));
		}
		return picture;
	};
	const read_autosave = () => new Promise((done) => {
		const request = indexedDB.open("justpaint");
		request.onsuccess = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains("autosaves")) {
				db.close();
				done(null);
				return;
			}
			const read = db.transaction("autosaves").objectStore("autosaves").get(`image#${location.hash.replace(/^#local:/, "")}`);
			read.onsuccess = () => {
				db.close();
				done(read.result?.image);
			};
		};
	});
	/** How many pixels of the autosave are not as the picture is shown. */
	monkey.compare_autosave = async () => {
		const blob = await read_autosave();
		return blob ? count_differences(await createImageBitmap(blob, { colorSpaceConversion: "none" }), as_shown()) : Infinity;
	};
	/** Closes what lies over the picture. */
	monkey.close_windows = () => {
		document.querySelectorAll(".window").forEach((element) => {
			if (!element.matches(".tool-window, .thumbnail-window")) {
				element.$window?.close(true);
			}
		});
		document.querySelector("dialog[open]")?.close();
		document.querySelector(".just-settings:not([hidden]) button")?.click();
	};
}
// #endregion

// #region Chance
/** @param {number} seed the same numbers every time (mulberry32) */
function make_chance(seed) {
	const random = () => {
		seed = seed + 0x6d2b79f5 | 0;
		let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
	};
	const between = (from, to) => from + random() * (to - from);
	const whole = (from, to) => Math.floor(between(from, to + 1));
	const maybe = (share) => random() < share;
	const pick = (list) => list[Math.floor(random() * list.length)];
	/** @param {Record<string, number>} weights */
	const weighted = (weights) => {
		let left = random() * Object.values(weights).reduce((sum, weight) => sum + weight, 0);
		return Object.keys(weights).find((key) => (left -= weights[key]) < 0) ?? Object.keys(weights)[0];
	};
	const round = (value) => Math.round(value * 1000) / 1000;
	/** Mostly on the picture. @returns {[number, number]} */
	const spot = () => (maybe(0.8) ? [round(random()), round(random())] : [round(between(-0.15, 1.15)), round(between(-0.15, 1.15))]);
	const key = () => weighted(KEYS);
	/** The button, a key that is held, and what else happens before the button is released. */
	const manner = () => ({
		...(maybe(0.2) ? { button: "right" } : {}),
		...(maybe(0.12) ? { held: pick(["Shift", "Shift", "Control"]) } : {}),
		...(maybe(0.2) ? { meanwhile: pick([{ key: key() }, { key: key() }, { key: key() }, { press: "right" }, { press: "left" }, { blur: true }, { wheel: pick([-120, 120]) }]) } : {}),
	});
	return { between, whole, maybe, pick, weighted, round, spot, key, manner, list: (from, to, make) => Array.from({ length: whole(from, to) }, make) };
}
/** @type {Record<string, number>} */
const KEYS = {
	"Escape": 8, "Delete": 5, "Enter": 4, "Backspace": 1, "ArrowLeft": 2, "ArrowRight": 2, "ArrowUp": 2, "ArrowDown": 2,
	"Control+z": 12, "Control+y": 7, "Control+a": 3, "Control+c": 3, "Control+x": 2, "Control+v": 4, "Control+Shift+X": 2, "Control+Shift+I": 1,
	"p": 1, "b": 1, "e": 1, "t": 1, "Control++": 2, "Control+-": 2, "+": 1, "-": 1, "Control+0": 1, "Control+1": 1, "Control+r": 0.5, "Control+g": 0.5, "Shift+F10": 1,
	"s": 2, "i": 0.5, "z": 0.5, " ": 2, "Control+ ": 1, "Alt+ArrowRight": 1, "Alt+ArrowUp": 1, "Control+Alt+ArrowLeft": 0.5, "Control+NumpadAdd": 1, "Control+NumpadSubtract": 1, "PageDown": 0.5, "Home": 0.5,
};
// #endregion

// #region What the monkey can do
/** @type {import("@playwright/test").Page} */
let page;
/** @param {Place} place @param {{ x: number, y: number }} [from] */
const find = (place, from) => ("by" in place ? { x: from.x + place.by[0], y: from.y + place.by[1] } : page.evaluate((place) => monkey.find(place), place));

// #region Fingers
/** On a phone: what sends them. @type {import("@playwright/test").CDPSession | null} */
let touch = null;
const PHONES = [[360, 640], [360, 640], [412, 840], [780, 340], [360, 340]]; // (the last one: the keyboard is open)
/** Where all fingers are now; none: the last one is lifted. @param {{ x: number, y: number }[]} points @param {string} [type] */
const put_fingers = (points, type = points.length ? "touchMove" : "touchEnd") => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(({ x, y }, id) => ({ x, y, id })) });
/** @param {Place} place */
async function tap(place) {
	let point = await find(place);
	if (!point && "of" in place) { // (in a sheet that is not open)
		const group = await page.evaluate((place) => monkey.group_of(place), place);
		const button = group && await find({ of: `.${group} > .just-group-collapsed` });
		if (button) {
			await page.touchscreen.tap(button.x, button.y);
			await page.waitForTimeout(30);
			point = await find(place);
		}
	}
	if (point) {
		await page.touchscreen.tap(point.x, point.y);
	}
	return Boolean(point);
}
/** One finger; `meanwhile` a second one lands, or the system takes the touch. */
async function drag_finger({ from, to = [], meanwhile }) {
	const start = await find(from);
	if (!start) {
		return;
	}
	const inside = ({ x, y }) => ({ x: Math.max(1, x), y: Math.max(1, y) }); // (the browser refuses others)
	let last = inside(start);
	await put_fingers([last], "touchStart");
	for (const [i, place] of to.entries()) {
		const goal = inside(await find(place, start) ?? start);
		for (let part = 1; part <= 4; part++) {
			await put_fingers([{ x: last.x + (goal.x - last.x) * part / 4, y: last.y + (goal.y - last.y) * part / 4 }]);
		}
		last = goal;
		if (i === 0 && meanwhile?.finger) {
			const second = inside(await find(meanwhile.finger));
			await put_fingers([last, second], "touchStart");
			for (let part = 1; part <= 4; part++) {
				await put_fingers([{ x: last.x + part * 6, y: last.y }, { x: second.x - part * 9, y: second.y + part * 5 }]);
			}
			if (meanwhile.stays) { // (the first one goes on alone)
				await put_fingers([last]);
				await put_fingers([{ x: last.x + 30, y: last.y + 20 }]);
			}
			break;
		}
		if (i === 0 && meanwhile?.cancel) {
			await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
			return;
		}
	}
	await put_fingers([]);
}
/** Two fingers from the start. */
async function pinch({ at, apart, by }) {
	const { x, y } = await find(at);
	const pair = (distance, shift) => [{ x: Math.max(1, x - distance + shift), y }, { x: x + distance + shift, y: y + shift }];
	const [first, second] = pair(apart[0], 0);
	await put_fingers([first], "touchStart");
	await put_fingers([first, second], "touchStart");
	for (let part = 1; part <= 5; part++) {
		await put_fingers(pair(apart[0] + (apart[1] - apart[0]) * part / 5, by * part / 5));
	}
	await put_fingers([]);
	await page.waitForTimeout(40);
}
// #endregion

/** @param {Place} place @param {object} [options] @returns {Promise<boolean>} whether it was there */
async function click(place, options) {
	if (touch) {
		return await tap(place) && (options?.clickCount !== 2 || await tap(place));
	}
	const point = await find(place);
	if (point) {
		await page.mouse.move(point.x, point.y);
		await page.mouse.click(point.x, point.y, options);
	}
	return Boolean(point);
}

/** @param {{ from: Place, to?: Place[], button?: "left" | "right" | "middle", held?: string, meanwhile?: { key?: string, press?: "left" | "right", blur?: boolean, wheel?: number } }} args */
async function drag({ from, to = [], button = "left", held, meanwhile }) {
	if (touch) {
		await drag_finger({ from, to, meanwhile });
		return;
	}
	const start = await find(from);
	if (!start) {
		return;
	}
	if (held) {
		await page.keyboard.down(held);
	}
	await page.mouse.move(start.x, start.y);
	await page.mouse.down({ button });
	for (const [i, place] of to.entries()) {
		const { x, y } = await find(place, start) ?? start;
		await page.mouse.move(x, y, { steps: 3 });
		if (i === 0 && meanwhile?.key) {
			await page.keyboard.press(meanwhile.key);
		} else if (i === 0 && meanwhile?.press && meanwhile.press !== button) {
			await page.mouse.down({ button: meanwhile.press });
			await page.mouse.up({ button: meanwhile.press });
		} else if (i === 0 && meanwhile?.blur) {
			await page.evaluate(() => { window.dispatchEvent(new Event("blur")); }); // (Alt+Tab)
		} else if (i === 0 && meanwhile?.wheel) {
			await page.keyboard.down("Control");
			await page.mouse.wheel(0, meanwhile.wheel);
			await page.keyboard.up("Control");
		}
	}
	if (meanwhile) {
		await page.mouse.move(start.x + 9, start.y + 7, { steps: 2 }); // (it goes on after that)
	}
	await page.mouse.up({ button });
	if (held) {
		await page.keyboard.up(held);
	}
}

/** A button and one of the list that it opens. */
async function choose({ from, i }) {
	if (await click({ of: from })) {
		await click({ of: ".just-flyout:not([hidden]) .just-flyout-item", i });
	}
}

/** Undo as far as it goes, then Redo: every step has to look as it did when it was made. */
async function there_and_back() {
	await page.evaluate(() => { monkey.close_windows(); });
	await page.keyboard.press("Escape"); // (a menu)
	await click({ of: ".just-tools-grid button, .tool:nth-child(7)" }); // (the pencil: whatever was open is put down)
	await page.evaluate(() => { monkey.mark_step(); });
	const wrong = (name, details = "") => ({ name, details });
	// (Escape undid an open shape: the mark may be the start already, and not the last step.)
	let passed_mark = await page.evaluate(() => monkey.steps_left().redo === 0 || monkey.is_at_start());
	for (const [key, way] of [["Control+z", "undo"], ["Control+y", "redo"]]) {
		for (let left = await page.evaluate((way) => monkey.steps_left()[way], way); left > 0;) {
			await page.keyboard.press(key);
			const now = await page.evaluate((way) => monkey.steps_left()[way], way);
			if (now >= left) {
				return wrong(`${key} does not go on`, `${left} steps left, the focus is in ${await page.evaluate(() => monkey.get_focus())}`);
			}
			left = now;
			const problem = await page.evaluate(() => monkey.compare_with_truth());
			if (problem) {
				return { ...problem, details: `after ${way}: ${problem.details}` };
			}
			passed_mark ||= way === "redo" && await page.evaluate(() => monkey.is_at_mark());
		}
		if (way === "undo" && !await page.evaluate(() => monkey.is_at_start())) {
			return wrong("Undo does not lead to the start");
		}
	}
	if (!passed_mark) {
		return wrong("Redo does not come back to where Undo began");
	}
	listener_counts.push(await page.evaluate(() => monkey.listeners()));
}
/** At the same quiet moment each time. @type {Record<string, number>[]} */
let listener_counts = [];
/** A listener that is forgotten each time makes more and more of them. */
function growing_listeners() {
	const last = listener_counts.slice(-5);
	const growing = last.length < 5 ? [] : Object.keys(last[4]).filter((key) => last.every((counts, i) => i === 0 || (counts[key] ?? 0) > (last[i - 1][key] ?? 0)));
	return growing.length ? { name: "more and more listeners", details: growing.map((key) => `${key}: ${last.map((counts) => counts[key])}`).join("; ") } : null;
}

/** What is on the screen is what the canvas has. */
async function look() {
	const { width, height } = page.viewportSize();
	if (!touch) {
		await page.mouse.move(width / 2, height - 6); // (off the picture: a brush shows itself there)
	}
	await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
	// (Not of a polygon or a curve that is not finished: that is only on the screen yet.)
	const clip = await page.evaluate(() => !monkey.state().is_unfinished && monkey.show_only_picture(true));
	const png = clip && await page.screenshot({ clip });
	const problem = clip && await page.evaluate(([png, clip]) => monkey.compare_screen(png, clip), [png.toString("base64"), clip]);
	await page.evaluate(() => { monkey.show_only_picture(false); });
	return problem;
}

/** The page is loaded again: the autosave brings the picture back. */
async function reload() {
	await page.evaluate(() => { monkey.close_windows(); }); // (one of them pauses the autosave)
	let count;
	for (let tries = 0; tries < 20; tries++) {
		count = await page.evaluate(() => monkey.compare_autosave());
		if (!count) {
			break;
		}
		await page.waitForTimeout(250);
	}
	// (Nothing is stored of a picture without a single visible pixel.)
	if (count && !await page.evaluate(() => transparency)) {
		return { name: "the autosave is not what is shown", details: `${count} pixels` };
	}
	await page.reload();
	await wait_for_app();
}

/** Loads the page; also after a reload. */
async function wait_for_app() {
	await page.waitForFunction(() => document.readyState === "complete" && typeof selected_tool !== "undefined" && document.querySelector(".just-toolbar, .tool.selected"));
	await page.waitForTimeout(150); // (the autosave is read)
	await page.evaluate(() => monkey.begin());
	listener_counts = [];
}

/** The handles of what is open, or else the canvas's own. */
const HANDLES = ".selection:not(.turned) > .grab-region, .turned-frame > .grab-region, .open-shape > .grab-region, .textbox > .grab-region, .open-line-end";
const OBJECT = ".selection > canvas, .open-shape:not(.open-line), .open-line line";
/** What of the menus is safe to click: [menu, item]. (Not Open, Print and Exit, which leave the page.) */
const MENU_ITEMS = [[0, 0], [0, 7], [0, 8], [1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 7]];

const PHONE_MENU_ITEMS = [[0, 0], [0, 7], [0, 8], [1, 0], [1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3]];

/** @typedef {ReturnType<typeof make_chance>} Chance */
/** @typedef {{ is_just: boolean, tool: string, object: string, is_unfinished: boolean, size: number[], selection_size: number[], over: string, has_history: boolean, layers: number, has_panel: boolean }} State */
/**
 * What the monkey can do: `make` what is random about it, `play` it (what it returns is a problem).
 * @type {Record<string, { make: (chance: Chance, state: State) => Record<string, any>, play: (args: any) => Promise<unknown> }>}
 */
const ACTIONS = {
	// #region On the picture
	drag: { make: ({ spot, list, manner }) => ({ from: spot(), to: list(1, 4, spot), ...manner() }), play: drag },
	click: {
		make: ({ spot, maybe, pick }) => ({ at: spot(), ...(maybe(0.35) ? { button: pick(["right", "right", "middle"]) } : {}), ...(maybe(0.15) ? { clickCount: 2 } : {}) }),
		play: ({ at, ...options }) => click(at, options),
	},
	// (With fingers, on a phone.)
	pinch: {
		make: ({ spot, whole }) => ({ at: spot(), apart: [whole(20, 90), whole(20, 140)], by: whole(-60, 60) }),
		play: pinch,
	},
	drag_disturbed: {
		make: ({ spot, list, maybe }) => ({ from: spot(), to: list(1, 3, spot), meanwhile: maybe(0.7) ? { finger: spot(), stays: maybe(0.4) } : { cancel: true } }),
		play: drag,
	},
	phone_button: { make: ({ whole }) => ({ i: whole(0, 7) }), play: ({ i }) => click({ of: ".just-phone-options .just-button", i }) },
	phone_size: { make: ({ pick }) => ({ size: pick(PHONES) }), play: async ({ size: [width, height] }) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(80); } },
	// The layers (D-095).
	layers_panel: { make: () => ({}), play: () => click({ of: ".just-layers-button" }) },
	layer_key: { make: ({ pick }) => ({ key: pick(["Control+Shift+N", "Control+Shift+N", "Control+Shift+N", "Control+h", "Control+Shift+H", "Control+Shift+PageUp", "Control+Shift+PageDown", "Control+Shift+Delete", "Control+Shift+C"]) }), play: ({ key }) => page.keyboard.press(key) },
	layer_choose: { make: ({ whole }) => ({ i: whole(0, 5) }), play: ({ i }) => click({ of: ".just-layer:not(.just-layer-background)", i, part: [0.3, 0.7] }) },
	layer_eye: { make: ({ whole }) => ({ i: whole(0, 5) }), play: async ({ i }) => { const at = await find({ of: ".just-layer", i }); if (at) { await page.mouse.move(at.x, at.y); await click({ of: ".just-layer-eye", i }); } } },
	layer_menu: {
		make: ({ whole }) => ({ i: whole(0, 5), item: whole(0, 5) }),
		play: async ({ i, item }) => {
			await click({ of: ".just-layer:not(.just-layer-background)", i }, { button: "right" });
			await click({ of: ".just-layer-menu .just-flyout-item", i: item });
		},
	},
	layer_drag: { make: ({ whole }) => ({ from: { of: ".just-layer:not(.just-layer-background)", i: whole(0, 5) }, to: [{ by: [whole(-20, 20), whole(-260, 260)] }] }), play: drag },
	// (Three presses make a curve; a polygon ends with a double click.)
	finish: {
		make: ({ list, spot }) => ({ at: list(2, 4, spot) }),
		play: async ({ at }) => {
			for (const place of at) {
				await click(place);
			}
			await click(at.at(-1));
		},
	},
	handle: {
		make: ({ whole, list, manner, maybe }, { object }) => {
			const far = maybe(0.2) ? 400 : 90;
			return { from: { of: object ? HANDLES : ".canvas-area > .grab-region", i: whole(0, 7) }, to: list(1, 3, () => ({ by: [whole(-far, far), whole(-far, far)] })), ...manner() };
		},
		play: drag,
	},
	turn: { make: ({ list, spot, manner }) => ({ from: { of: ".turning-handle" }, to: list(1, 3, spot), ...manner() }), play: drag },
	move: {
		make: ({ whole, list, round, between, manner, maybe }, { object }) => {
			const far = maybe(0.15) ? 700 : 120;
			const part = [round(between(0.2, 0.8)), round(between(0.2, 0.8))];
			return { from: object === "textbox" ? { of: ".textbox", part: [part[0], -0.02] } : { of: OBJECT, part }, to: list(1, 3, () => ({ by: [whole(-far, far), whole(-far, far)] })), ...manner() };
		},
		play: drag,
	},
	wheel: {
		make: ({ spot, pick, maybe }) => ({ at: spot(), by: pick([[0, 120], [0, -120], [0, 400], [0, -400], [200, 0], [-200, 0]]), ...(maybe(0.4) ? { held: "Control" } : {}) }),
		play: async ({ at, by, held }) => {
			const { x, y } = await find(at);
			await page.mouse.move(x, y);
			if (held) { await page.keyboard.down(held); }
			await page.mouse.wheel(...by);
			if (held) { await page.keyboard.up(held); }
			await page.waitForTimeout(60);
		},
	},
	context_menu: {
		make: ({ spot, whole }) => ({ at: spot(), i: whole(0, 12) }),
		play: async ({ at, i }) => {
			await click(at, { button: "right" });
			await page.waitForTimeout(50);
			await click({ of: ".just-context-menu .menu-item:not([aria-disabled='true'])", i });
		},
	},
	// #endregion
	// #region Keys
	key: { make: ({ key }) => ({ key: key() }), play: ({ key }) => page.keyboard.press(key) },
	type: {
		make: ({ pick }) => ({ text: pick(["a", "Hey", "two words", "one\ntwo", "\n", "żółw", "WWWWWWWWWWWWWWWWWWWW", "p", "be"]) }),
		play: async ({ text }) => {
			await page.keyboard.type(text);
			await page.waitForTimeout(80); // (it is drawn a moment later)
		},
	},
	// #endregion
	// #region The toolbar
	tool: { make: ({ whole }) => ({ i: whole(0, 5) }), play: ({ i }) => click({ of: ".just-tools-grid button", i }) },
	brush: { make: ({ whole }) => ({ from: ".just-group-brushes .just-split-more", i: whole(0, 8) }), play: choose },
	shape: { make: ({ whole, maybe }) => ({ i: maybe(0.3) ? whole(0, 5) : whole(0, 22) }), play: ({ i }) => click({ of: ".just-shape", i }) },
	selection: { make: ({ pick }) => ({ from: ".just-group-selection .just-split-more", i: pick([0, 0, 0, 1, 1, 1, 2, 3, 4, 5]) }), play: choose },
	outline: { make: ({ whole }) => ({ from: ".just-shape-styles button:first-child", i: whole(0, 6) }), play: choose },
	fill: { make: ({ whole }) => ({ from: ".just-shape-styles button:last-child", i: whole(0, 6) }), play: choose },
	thickness: { make: ({ whole }) => ({ from: ".just-group-shapes .just-dropdown.just-big", i: whole(0, 3) }), play: choose },
	// (Three of them: the size, the opacity, and Fill's tolerance.)
	slider: {
		make: ({ whole, round, between, maybe }) => ({ i: whole(0, 1), to: round(maybe(0.7) ? between(0.7, 1) : between(0, 1)) }),
		play: async ({ i, to }) => {
			const slider = { of: ".just-side .just-slider", i };
			const [start, end] = [await find(slider), await find({ ...slider, part: [0.5, to] })];
			if (start && end && touch) {
				await page.touchscreen.tap(end.x, end.y);
			} else if (start && end) {
				await page.mouse.move(start.x, start.y);
				await page.mouse.down();
				await page.mouse.move(end.x, end.y, { steps: 3 });
				await page.mouse.up();
			}
		},
	},
	color: {
		make: ({ whole, maybe }) => ({ i: whole(0, 19), ...(maybe(0.3) ? { button: "right" } : {}) }),
		play: ({ i, button }) => click({ of: ".just-color", i }, { button }),
	},
	color_slot: { make: ({ whole }) => ({ i: whole(0, 1) }), play: ({ i }) => click({ of: ".just-color-slot", i }) },
	crop: { make: () => ({}), play: () => click({ of: ".just-image-grid button" }) },
	rotate: { make: ({ whole }) => ({ from: ".just-image-grid [data-tooltip]:nth-child(3)", i: whole(0, 2) }), play: choose },
	flip: { make: ({ whole }) => ({ from: ".just-image-grid [data-tooltip]:nth-child(4)", i: whole(0, 1) }), play: choose },
	text_bar: { make: ({ whole }) => ({ i: whole(0, 6) }), play: ({ i }) => click({ of: ".just-text-bar-group button", i }) },
	undo_button: { make: ({ whole }) => ({ i: whole(0, 1) }), play: ({ i }) => click({ of: `.just-menu-row [aria-keyshortcuts="Control+${"ZY"[i]}"]` }) },
	// #endregion
	// #region Windows, menus, settings
	resize_window: {
		make: ({ pick, maybe }, { size: [width, height] }) => ({ width: pick([25, 50, 80, 100, 125, 200].filter((value) => value * width < 160000)), height: pick([25, 50, 80, 100, 125, 200].filter((value) => value * height < 120000)), skew: maybe(0.3) ? pick([10, -20, 45]) : 0, key: maybe(0.8) ? "Enter" : "Escape" }),
		play: async ({ width, height, skew, key }) => {
			await click({ of: ".just-group-image .just-big:not(.just-group-collapsed)" });
			await click({ of: ".just-lock" });
			for (const [i, value] of [width, height, skew].entries()) {
				if (await click({ of: "dialog[open] .just-text-input", i })) {
					await page.keyboard.press("Control+a");
					await page.keyboard.type(String(value));
				}
			}
			await page.keyboard.press(key);
		},
	},
	image_properties: {
		make: ({ whole, maybe }) => ({ width: whole(20, 900), height: whole(20, 600), i: maybe(0.7) ? 1 : 0, key: maybe(0.8) ? "Enter" : "Escape" }),
		play: async ({ width, height, i, key }) => {
			await page.keyboard.press("Control+e");
			await click({ of: "dialog[open] input[name='just-transparency']", i });
			for (const [k, value] of [width, height].entries()) {
				if (await click({ of: "dialog[open] .just-text-input", i: k })) {
					await page.keyboard.press("Control+a");
					await page.keyboard.type(String(value));
				}
			}
			await page.keyboard.press(key);
		},
	},
	edit_colors: {
		make: ({ whole }) => ({ i: whole(0, 47) }),
		play: async ({ i }) => {
			await click({ of: ".just-edit-colors" });
			await page.waitForTimeout(50);
			await click({ of: ".window button, dialog[open] button", i });
			await page.keyboard.press("Enter");
		},
	},
	zoom_to: {
		make: ({ pick }) => ({ percent: pick([25, 50, 75, 100, 100, 130, 150, 200, 300, 800]) }),
		play: async ({ percent }) => {
			await click({ of: ".just-zoom-input" });
			await page.keyboard.type(String(percent));
			await page.keyboard.press("Enter");
			await page.waitForTimeout(50);
		},
	},
	zoom_button: { make: ({ whole }) => ({ i: whole(0, 2) }), play: ({ i }) => click({ of: ".just-status-bar > .just-button", i }) },
	menu: {
		make: ({ pick }) => ({ item: pick(touch ? PHONE_MENU_ITEMS : MENU_ITEMS) }),
		play: async ({ item: [menu, i] }) => {
			await click({ of: ".just-menu-row .menu-button", i: menu });
			await page.waitForTimeout(50);
			await click({ of: ".menu-popup .menu-item", i });
		},
	},
	/** Whatever lies over the picture: one of its buttons, Escape, or a click beside it. */
	leave: {
		make: ({ maybe, whole, spot }, { over }) => (maybe(0.4) ? { key: "Escape" } : maybe(0.7) ? { of: `${over} :is(button, .menu-item, input)`, i: whole(0, 30) } : { at: spot() }),
		play: ({ key, of, i, at }) => (key ? page.keyboard.press(key) : click(at ?? { of, i })),
	},
	settings: { make: () => ({}), play: () => click({ of: ".just-menu-row > .just-button:last-child" }) },
	history: { make: () => ({}), play: () => page.keyboard.press("Control+Shift+y") },
	history_step: { make: ({ whole }) => ({ i: whole(0, 60) }), play: ({ i }) => click({ of: ".just-history-step", i }) },
	history_close: { make: () => ({}), play: () => click({ of: ".just-history .window-close-button" }) },
	theme: {
		make: ({ pick }) => ({ theme: pick(["just-light.css", "just-dark.css", "classic.css"]) }),
		play: async ({ theme }) => {
			await page.evaluate(async (theme) => { (await import("/src/theme.js")).set_theme(theme); }, theme);
			await page.waitForFunction((theme) => document.getElementById("theme-link").getAttribute("href").endsWith(`/${theme}`), theme);
			await page.waitForTimeout(100);
		},
	},
	// (In a narrow one the toolbar's groups fold into buttons.)
	window_size: { make: ({ pick }) => ({ width: pick([1400, 1400, 1000, 700]), height: pick([850, 850, 600]) }), play: (size) => page.setViewportSize(size) },
	win98_tool: { make: ({ whole }) => ({ i: whole(0, 15) }), play: ({ i }) => click({ of: ".tool", i }) },
	// #endregion
	// #region Checks that take a moment
	look: { make: () => ({}), play: look },
	there_and_back: { make: () => ({}), play: there_and_back },
	reload: { make: () => ({}), play: reload },
	wait: { make: ({ pick }) => ({ ms: pick([200, 600, 1300]) }), play: ({ ms }) => page.waitForTimeout(ms) },
	// #endregion
};

/**
 * What a user would do next, as things are, and how likely.
 * @param {State} state
 * @returns {Record<string, number>}
 */
function likely({ is_just, tool, object, is_unfinished, over, has_history, layers, has_panel }) {
	if (over) {
		return { leave: 30, key: 2, drag: 2 };
	}
	if (!is_just) {
		return { drag: 20, click: 8, key: 10, win98_tool: 15, handle: object ? 10 : 0, move: object ? 10 : 0, type: object === "textbox" ? 15 : 0, theme: 12 };
	}
	const is_shape = /LINE|CURVE|RECTANGLE|POLYGON|ELLIPSE|JUST/.test(tool);
	const other_tool = object || is_unfinished ? 0.3 : 1; // (what is open is more interesting)
	const with_fingers = touch ? { pinch: 9, drag_disturbed: 9, phone_button: 9, phone_size: 1.5, wheel: 0, context_menu: 0, window_size: 0, key: 2, thickness: 0, brush: 0, selection: 0, zoom_button: 0, undo_button: 8 } : {};
	return {
		drag: object ? 8 : 22, click: 6, finish: is_unfinished ? 20 : 1, wheel: 4, context_menu: /SELECT/.test(tool) ? 5 : 0,
		handle: object ? 18 : 1, turn: object ? 16 : 0, move: object ? 16 : 0,
		key: 18, type: object === "textbox" ? 30 : 0.5, text_bar: object === "textbox" ? 6 : 0,
		tool: 9 * other_tool, brush: 5 * other_tool, shape: 12 * other_tool, selection: 9 * other_tool,
		outline: is_shape ? 4 : 0, fill: is_shape ? 5 : 0, thickness: is_shape ? 2 : 0, slider: 4,
		color: 7, color_slot: 1, crop: object === "selection" ? 1.5 : 0, rotate: 2, flip: 2, resize_window: 1.2, image_properties: 0.8, edit_colors: 0.4, undo_button: 3,
		zoom_to: 2, zoom_button: 1, menu: 2, settings: 0.4, history: has_history ? 0 : 0.7, history_step: has_history ? 12 : 0, history_close: has_history ? 3 : 0,
		layers_panel: has_panel ? 0.3 : options.layers === "no" ? 0 : 2.5, layer_key: has_panel ? 6 * other_tool : 0, layer_choose: layers > 1 && has_panel ? 8 : 0, layer_eye: has_panel ? 1.5 : 0,
		layer_menu: has_panel ? 4 : 0, layer_drag: layers > 1 && has_panel ? 3 : 0,
		theme: 0.7, window_size: 0.7, look: 5, there_and_back: 1.5, reload: 0.4, wait: 0.7,
		...with_fingers,
	};
}
// #endregion

// #region Playing
/** What is no problem: the clipboard was empty, or had text (also in Polish); an older version without the module that begin() asks for. */
const FINE = /Error getting the Clipboard|can't be inserted into Paint|Schowka|just-shapes\.js:0\)$/;
/** Since the last look. @type {Problem[]} */
let reported = [];

/** @param {import("@playwright/test").Browser} browser @param {Record<string, any>} settings */
async function open_page(browser, { url, theme, language, scale, phone }) {
	const on_phone = phone === "yes";
	const opened = await open_app(browser, url, { theme, scale, viewport: on_phone ? { width: 360, height: 640 } : { width: 1400, height: 850 }, phone: on_phone, init: page_side, go: false });
	({ page } = opened);
	touch = on_phone ? await opened.context.newCDPSession(page) : null;
	await opened.context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await page.addInitScript((language) => { localStorage["jspaint language"] = language; }, language);
	reported = [];
	const report = (name, details) => {
		if (!FINE.test(details)) {
			reported.push({ name, details });
		}
	};
	page.on("pageerror", (error) => { report("an error in the page", error.stack ?? String(error)); });
	page.on("console", (message) => {
		if (message.type() === "error") {
			report("an error in the console", `${message.text()} (${message.location().url}:${message.location().lineNumber})`);
		}
	});
	page.on("request", (request) => {
		if (!/^(data|blob):/.test(request.url()) && new URL(request.url()).host !== new URL(url).host) {
			report("a request to another host", request.url());
		}
	});
	page.on("filechooser", () => { }); // (nobody chooses a file)
	page.on("dialog", (dialog) => {
		report("a message of the browser", dialog.message());
		dialog.dismiss();
	});
	await page.goto(url);
	await wait_for_app();
	return opened.context;
}

const is_known = ({ name, details }) => Boolean(options.ignore) && new RegExp(options.ignore).test(`${name}: ${details}`);

/** Whether everything is in order, after a moment for what takes one. @returns {Promise<Problem | undefined>} */
async function find_problem() {
	let problems = [];
	for (const wait of [0, 50, 150, 400, 900]) {
		await page.waitForTimeout(wait);
		await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
		problems = [...reported, ...await page.evaluate(() => monkey.problems())].filter((problem) => !is_known(problem));
		if (!problems.length || reported.length) {
			break;
		}
	}
	return problems[0];
}

/**
 * Plays actions on a fresh page until something is wrong, or there are no more.
 * @param {import("@playwright/test").Browser} browser
 * @param {Record<string, any>} settings
 * @param {(played: Action[]) => Promise<Action | undefined>} next
 * @returns {Promise<{ played: Action[], problem?: Problem }>}
 */
async function play(browser, settings, next) {
	const context = await open_page(browser, settings);
	/** @type {Action[]} */
	const played = [];
	try {
		for (let action = await next(played); action; action = await next(played)) {
			played.push(action);
			const [name, args] = action;
			let timer;
			const too_long = new Promise((done) => { timer = setTimeout(done, 30000, { name: "it hangs", details: name }); });
			const problem = await Promise.race([
				(async () => {
					const found = await ACTIONS[name].play(args);
					return found?.name && !is_known(found) ? found : growing_listeners() ?? await find_problem();
				})(),
				too_long,
			]);
			clearTimeout(timer);
			if (options.verbose) {
				console.log(`${describe(action)}  ->  ${JSON.stringify(await page.evaluate(() => monkey.state()))}`);
			}
			if (problem) {
				return { played, problem };
			}
		}
		return { played };
	} finally {
		await context.close();
	}
}
/** @param {Action[]} actions */
const from_list = (actions) => (/** @type {Action[]} */ played) => Promise.resolve(actions[played.length]);

/**
 * Leaves out actions for as long as the same problem comes, then what is special about each one.
 * @param {(actions: Action[]) => Promise<Action[] | null>} still_fails up to the one that fails; null: no more
 * @param {Action[]} actions
 */
async function shrink(still_fails, actions) {
	const until = Date.now() + options.shrink * 1000;
	const attempt = async (/** @type {Action[]} */ fewer) => {
		const failed = Date.now() < until && await still_fails(fewer);
		actions = failed || actions;
		return Boolean(failed);
	};
	for (let size = Math.ceil(actions.length / 2); size >= 1; size = size > 1 ? Math.ceil(size / 2) : 0) {
		for (let at = actions.length - size; at > -size; at -= size) { // (from the end: the cause is mostly near)
			const start = Math.max(0, at);
			await attempt([...actions.slice(0, start), ...actions.slice(start + size)]);
		}
	}
	for (let i = actions.length - 1; i >= 0; i--) {
		for (const key of ["meanwhile", "held", "button", "clickCount"]) {
			if (actions[i]?.[1][key]) {
				const args = Object.fromEntries(Object.entries(actions[i][1]).filter(([name]) => name !== key));
				await attempt(actions.with(i, [actions[i][0], args]));
			}
		}
		while (actions[i]?.[1].to?.length > 1 && await attempt(actions.with(i, [actions[i][0], { ...actions[i][1], to: actions[i][1].to.slice(1) }]))) { /* once more */ }
	}
	return actions;
}
// #endregion

const describe = (/** @type {Action} */ [name, args]) => `  ${name} ${JSON.stringify(args)}`;
await serve(variants, options.port);
const browser = await launch({ gpu: false });
const out = resolve(options.out);
let failures = 0;
try {
	for (const { name: variant, url } of variants) {
		if (options.replay) {
			const { settings, actions } = JSON.parse(readFileSync(options.replay, "utf8"));
			const { played, problem } = await play(browser, { ...settings, url }, from_list(actions));
			failures += problem ? 1 : 0;
			console.log(problem ? `${variant}: ${problem.name}: ${problem.details}\n  after ${describe(played.at(-1)).trim()}` : `${variant}: all is well after ${played.length} actions`);
			continue;
		}
		const first_seed = options.seed || Date.now() % 1e6;
		for (let run = 0; run < options.runs; run++) {
			const seed = first_seed + run;
			const chance = make_chance(seed);
			const settings = {
				theme: chance.pick(["just-light.css", "just-dark.css"]),
				language: chance.pick(["en", "en", "pl"]),
				scale: chance.pick([1, 1, 1.25]),
				zoom: chance.pick([1, 1, 0.5, 1.3, 2]),
				transparent: chance.pick(["no", "no", "no", "yes"]),
				phone: "no",
			};
			for (const key of Object.keys(settings)) {
				settings[key] = options[key] || settings[key];
			}
			console.log(`seed ${seed}: ${JSON.stringify(settings)}`);
			/** @type {Action[]} */
			const first = [
				...(settings.zoom === 1 ? [] : [["zoom_to", { percent: settings.zoom * 100 }]]),
				...(settings.transparent === "yes" ? [["image_properties", { width: 500, height: 300, i: 0, key: "Enter" }], ["key", { key: "Control+a" }], ["key", { key: "Delete" }]] : []),
			];
			/** @type {Action[]} */
			const last = [["look", {}], ["there_and_back", {}], ["look", {}]];
			const until = Date.now() + options.seconds * 1000;
			let ending = 0;
			const { played, problem } = await play(browser, { ...settings, url }, async (played) => {
				if (played.length < first.length) {
					return first[played.length];
				}
				if (ending || Date.now() > until || played.length >= options.actions) {
					return last[ending++];
				}
				const state = await page.evaluate(() => monkey.state());
				const name = chance.weighted(likely(state));
				return [name, ACTIONS[name].make(chance, state)];
			});
			if (!problem) {
				console.log(`  all is well after ${played.length} actions`);
				continue;
			}
			failures++;
			console.log(`  ${problem.name}: ${problem.details}\n  at action ${played.length}: ${describe(played.at(-1)).trim()}`);
			mkdirSync(out, { recursive: true });
			const file = `${out}/${seed}.json`;
			const save = (/** @type {Action[]} */ actions) => { writeFileSync(file, `{ "seed": ${seed}, "settings": ${JSON.stringify(settings)}, "problem": ${JSON.stringify(problem)}, "actions": [\n${actions.map((action) => JSON.stringify(action)).join(",\n")}\n] }\n`); };
			save(played);
			if (options.shrink) {
				const actions = await shrink(async (fewer) => {
					const again = await play(browser, { ...settings, url }, from_list(fewer));
					return again.problem?.name === problem.name ? again.played : null;
				}, played);
				save(actions);
				console.log(`  the shortest that still does it, ${actions.length} actions (${file}):\n${actions.map((action) => `  ${describe(action)}`).join("\n")}`);
			}
		}
	}
} finally {
	await browser.close();
}
process.exit(failures ? 1 : 0);
