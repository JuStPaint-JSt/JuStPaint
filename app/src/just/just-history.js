// @ts-check
/* global $Window, current_history_node, localize, redos, root_history_node, undos */
// Edit > History in the Just UI (D-075). Windows 11 Paint has none, so this is ours: every step
// in the order it was made, with a small picture of what it changed. A line at the side joins
// them; steps that were undone and then left behind by a new one stand on a line of their own, so
// no "tree" mode is needed. The Win98 UI keeps upstream's window (functions.js).
// Loaded when it is first opened (just.js).
import { go_to_history_node, place_window } from "../functions.js";
import { $G } from "../helpers.js";
import { remembers_recent } from "../storage.js";
import { LOCALE, animations_on, el, icon, svg_el, when_still } from "./just-ui.js";

/** The height of a step, as in just.css (px). */
const ROW = 48;
/** The first line's distance from the edge, and between two lines (px). */
const LANE_START = 16;
const LANE = 14;
/** More lines than this lie on each other: the names need the room. */
const MAX_LANES = 6;
const THUMBNAIL = { width: 52, height: 36 };
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });

/** The icon of a step, by its picture in the Win98 window (help/). WHY not by its name: that can have an angle, a shape or "(Selection)" in it. */
const ICONS = {
	p_airb: "brush",
	p_brush: "brush",
	p_color: "colors",
	p_curve: "shapes",
	p_cut: "cut",
	p_delete: "delete",
	p_erase: "eraser",
	p_fliph: "flip-horizontal",
	p_flipv: "flip",
	p_free: "free-form",
	p_invert: "invert-colors",
	p_line: "shapes",
	p_make_opaque: "image-properties",
	p_monochrome: "colors",
	p_open: "open",
	p_oval: "shapes",
	p_paint: "fill",
	p_paste: "paste",
	p_pencil: "pencil",
	p_poly: "shapes",
	p_rect: "shapes",
	p_rotate_ccw: "rotate-left",
	p_rotate_cw: "rotate",
	p_rrect: "shapes",
	p_save: "save",
	p_sel: "select",
	p_skew_h: "resize",
	p_skew_v: "resize",
	p_stretch_both: "resize",
	p_stretch_h: "resize",
	p_stretch_v: "resize",
	p_txt: "text",
};
/** Steps that share their picture there, or have none, by the engine's name. */
const OWN_ICONS = {
	"New": "new",
	"Crop": "crop",
	"Select All": "select-all",
	"Invert Selection": "invert-selection",
	"Turn Selection": "rotate",
	"Clear Image": "delete",
	"Remove background": "remove-background",
	"Resize Canvas": "canvas-size",
	"Enlarge Canvas For Paste": "canvas-size",
	...Object.fromEntries(["New layer", "Duplicate layer", "Merge down", "Move layer", "Delete layer", "Hide layer", "Show layer", "Hide background", "Show background", "Background color"].map((name) => [name, "layers"])),
};
/** What Just calls otherwise than the engine. */
const OWN_NAMES = {
	"Free-Form Select": "Free-form",
	"Select": "Selection",
	"Select All": "Select all",
	"Invert Selection": "Invert selection",
	"Eraser/Color Eraser": "Eraser",
	"Fill With Color": "Fill",
	"Rounded Rectangle": "Rounded rectangle",
	"Invert Colors": "Invert color",
	"Clear Image": "Clear",
};
/** By the engine's name, in English or in the user's language: it localizes some of its names, others not. @param {Record<string, string>} table */
const by_name = (table) => new Map(Object.entries(table).flatMap(([name, value]) => [name, localize(name)].map((key) => /** @type {const} */ ([key, value]))));

/** @type {OSGUI$Window | null} */
let $history = null;

/**
 * Every step of the history, in the order they were made.
 * @returns {HistoryNode[]}
 */
function get_steps() {
	const steps = [root_history_node];
	for (const step of steps) {
		steps.push(...step.futures); // (the loop goes on through them)
	}
	return steps.sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * The lines that join the steps. The first one is the way to the picture as it is now, and on
 * to what Redo brings back.
 * @param {HistoryNode[]} steps
 * @returns {{ steps: HistoryNode[], lane: number }[]}
 */
function get_lines(steps) {
	const row = new Map(steps.map((step, i) => [step, i]));
	const main = [...undos, current_history_node, ...[...redos].reverse()];
	const lines = [{ steps: main, lane: 0 }];
	const line_of = new Map(main.map((step) => [step, lines[0]]));
	/** The row where each lane is free again. */
	const busy_until = [Infinity];
	for (const step of steps) {
		if (line_of.has(step)) {
			continue;
		}
		// A new line, from the step it left; it goes on with the newest step each time.
		const line = { steps: [step], lane: 0 };
		while (line.steps.at(-1).futures.length) {
			line.steps.push(line.steps.at(-1).futures.at(-1));
		}
		const from = row.get(step.parent);
		const free = busy_until.findIndex((until) => until <= from);
		line.lane = free < 0 ? busy_until.length : free;
		busy_until[line.lane] = row.get(line.steps.at(-1));
		line.steps.forEach((step) => { line_of.set(step, line); });
		lines.push(line);
	}
	return lines;
}

/**
 * The lines and a dot for each step.
 * @param {HistoryNode[]} steps
 */
function draw_lines(steps) {
	const lines = get_lines(steps);
	const row = new Map(steps.map((step, i) => [step, i]));
	const x_of = (/** @type {number} */ lane) => LANE_START + Math.min(lane, MAX_LANES - 1) * LANE;
	const y_of = (/** @type {HistoryNode} */ step) => (row.get(step) + 0.5) * ROW;
	const line_of = new Map(lines.flatMap((line) => line.steps.map((step) => /** @type {const} */ ([step, line]))));
	const paths = lines.flatMap(({ steps, lane }) => {
		const x = x_of(lane);
		if (lane === 0) {
			// Done, and what Redo would do.
			return [["done", undos[0] ?? current_history_node, current_history_node], ["", current_history_node, steps.at(-1)]]
				.map(([class_name, from, to]) => svg_el("path", { "class": String(class_name), d: `M${x} ${y_of(/** @type {HistoryNode} */(from))}V${y_of(/** @type {HistoryNode} */(to))}` }));
		}
		const from_x = x_of(line_of.get(steps[0].parent).lane);
		const from_y = y_of(steps[0].parent);
		return [svg_el("path", { d: `M${from_x} ${from_y}C${from_x} ${from_y + ROW * 0.6} ${x} ${from_y + ROW * 0.4} ${x} ${from_y + ROW}V${y_of(steps.at(-1))}` })];
	});
	const dots = steps.map((step) => svg_el("circle", {
		"class": step === current_history_node ? "current" : undos.includes(step) ? "done" : "",
		cx: String(x_of(line_of.get(step).lane)),
		cy: String(y_of(step)),
		r: step === current_history_node ? "5" : "3.5",
	}));
	const lanes = Math.min(MAX_LANES, 1 + Math.max(...lines.map(({ lane }) => lane)));
	const width = LANE_START + lanes * LANE;
	const svg = svg_el("svg", { "class": "just-history-lines", "aria-hidden": "true", width: String(width), height: String(steps.length * ROW) }, [...paths, ...dots]);
	return { svg, width };
}

/**
 * What a step changed, in small; nothing where the picture stayed as it was.
 * WHY only while it is in view: a history has no end, and each of these is a canvas.
 * @param {HTMLElement} place
 * @param {HistoryNode} step
 * @param {boolean} in_view
 */
function show_thumbnail(place, step, in_view) {
	const image = step.selection_image ?? (step.picture === step.parent?.picture ? null : step.picture?.image);
	if (!image) {
		return;
	}
	if (!in_view) {
		place.querySelector("canvas")?.remove();
		return;
	}
	if (place.querySelector("canvas")) {
		return;
	}
	const canvas = el("canvas");
	canvas.width = Math.round(THUMBNAIL.width * devicePixelRatio);
	canvas.height = Math.round(THUMBNAIL.height * devicePixelRatio);
	const scale = Math.min(devicePixelRatio, canvas.width / image.width, canvas.height / image.height);
	const width = image.width * scale;
	const height = image.height * scale;
	const ctx = canvas.getContext("2d");
	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
	place.append(canvas);
}

/** @param {import("../functions.js").WindowPlace} [place] of the Win98 one, which it stands in for */
function show_history(place) {
	$history?.close();
	const own_icons = by_name(OWN_ICONS);
	const own_names = by_name(OWN_NAMES);
	const of_selection = ` (${localize("Selection")})`;

	const list = el("div", "just-history-list");
	list.tabIndex = 0;
	list.setAttribute("role", "listbox");
	list.setAttribute("aria-label", localize("History"));
	/** Under the current step; it glides from one to the next. */
	const mark = el("div", "just-history-mark");
	const lines = el("div");
	const count = el("div", "just-history-count");
	list.append(mark, lines);
	/** "Earlier drawings", under the steps (D-079); not even loaded while Settings has them off (D-082). */
	const earlier = el("div");
	/** @type {{ section: HTMLElement, refresh: () => Promise<void> } | null} */
	let drawings = null;
	const refresh_earlier = async () => {
		if (!remembers_recent()) {
			drawings?.section.remove();
			drawings = null;
			return;
		}
		if (!drawings) {
			drawings = (await import("./just-recent.js")).make_earlier_drawings();
			earlier.append(drawings.section);
		}
		await drawings.refresh();
	};

	/** @type {Map<HistoryNode, HTMLElement>} */
	const rows = new Map();
	/** @type {HistoryNode[]} */
	let steps = [];
	/** @type {Map<Element, HistoryNode>} */
	const step_at = new Map();
	const in_view = new IntersectionObserver((entries) => {
		for (const { target, isIntersecting } of entries) {
			show_thumbnail(/** @type {HTMLElement} */(target.querySelector(".just-history-thumbnail")), step_at.get(target), isIntersecting);
		}
	}, { root: list, rootMargin: `${2 * ROW}px 0px` });

	/** @param {HistoryNode} step */
	const make_row = (step) => {
		const [file_name] = [step.icon].flat();
		const icon_id = own_icons.get(step.name.replace(of_selection, "")) ?? ICONS[file_name?.split(".")[0]] ?? "history";
		const label = localize(own_names.get(step.name) ?? (step.name || "Unknown"));
		const row = el("div", "just-history-step", [
			el("div", "just-history-thumbnail", [icon(icon_id)]),
			el("div", "just-history-text", [
				el("div", "just-history-name", [label]),
				el("div", "just-history-time", [step === root_history_node ? localize("Start") : TIME.format(step.timestamp)]),
			]),
			icon(icon_id),
		]);
		row.setAttribute("role", "option");
		row.id = `just-history-${rows.size}`;
		step_at.set(row, step);
		in_view.observe(row);
		return row;
	};
	/** @param {boolean} [opening] */
	const update = (opening = false) => {
		steps = get_steps();
		if (rows.size && !rows.has(steps[0])) {
			// A new document.
			rows.forEach((row) => { row.remove(); in_view.unobserve(row); });
			rows.clear();
			step_at.clear();
			refresh_earlier(); // (the one that was open is among them now)
		}
		const { svg, width } = draw_lines(steps);
		lines.replaceChildren(svg);
		list.style.setProperty("--just-history-lines", `${width}px`);
		for (const step of steps) {
			if (!rows.has(step)) {
				const row = make_row(step);
				rows.set(step, row);
				list.append(row); // (steps are only ever added at the end)
			}
			const row = rows.get(step);
			const is_current = step === current_history_node;
			row.classList.toggle("just-history-undone", !is_current && !undos.includes(step));
			row.setAttribute("aria-selected", String(is_current));
		}
		count.textContent = localize("Steps: %1", String(steps.length - 1));
		const at = steps.indexOf(current_history_node);
		mark.style.transform = `translateY(${at * ROW}px)`;
		list.setAttribute("aria-activedescendant", rows.get(current_history_node).id);
		// (Not scrollIntoView(): it can scroll the whole page too.)
		const top = Math.min(at * ROW, Math.max(list.scrollTop, (at + 1) * ROW - list.clientHeight));
		if (top !== list.scrollTop) {
			list.scrollTo({ top, behavior: animations_on() && !opening ? "smooth" : "instant" });
		}
	};

	list.addEventListener("click", ({ target }) => {
		const step = step_at.get(/** @type {Element} */(target).closest(".just-history-step"));
		if (step) {
			go_to_history_node(step);
		}
	});
	// The arrow keys go through all steps in their order; Undo and Redo only along the first line.
	list.addEventListener("keydown", (event) => {
		if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
			return;
		}
		const at = steps.indexOf(current_history_node);
		const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: steps.length - 1 }[event.key];
		if (to === undefined) {
			return;
		}
		event.preventDefault();
		if (steps[to] && to !== at) {
			go_to_history_node(steps[to]);
		}
	});

	const $w = $history = $Window({ title: localize("History"), resizable: false });
	$w.addClass("just-history");
	$w.$content.append(count, list, earlier);
	const on_update = () => { update(); };
	$G.on("history-update", on_update);
	$w.on("close", () => {
		$G.off("history-update", on_update);
		in_view.disconnect();
		// WHY: a closed window can stay in memory (its button was focused last), but not the pictures of its steps.
		// (They go last: they are still seen as the window leaves.)
		when_still($w[0]).then(() => { list.querySelectorAll("canvas").forEach((canvas) => { canvas.remove(); }); });
		rows.clear();
		step_at.clear();
		steps = [];
		$history = null;
	});
	place_window($w, place);
	update(true);
	list.focus();
	refresh_earlier().then(() => { // (before the window is first painted, or a moment later)
		if ($history === $w) {
			place_window($w, place);
			update(true); // (the list is lower now: the current step must still be in view)
		}
	});
	return $w;
}

export { show_history };
