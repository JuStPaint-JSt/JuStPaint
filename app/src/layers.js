// @ts-check
/* global current_history_node, main_canvas, transparency */
// The layers of a picture (D-094; the Just UI's panel: just/just-layers.js). The active one is
// `main_canvas`, where every tool draws; the others exist only as their snapshots in the history.
// Everything that wants the whole picture - the screen, a file, the clipboard, the autosave -
// takes it from here: without layers that is `main_canvas` itself.
import { free_canvas, make_canvas } from "./helpers.js";
import { changed_between, draw_part_of_snapshot, draw_snapshot, empty_picture, take_snapshot, union } from "./picture-snapshots.js";

/** @typedef {import("./picture-snapshots.js").PictureBox} PictureBox */
/** @typedef {import("./picture-snapshots.js").PictureSnapshot} PictureSnapshot */
/** @typedef {{ picture: PictureSnapshot, hidden: boolean }} Layer */
/**
 * Of one step of the history; never changed, only replaced (steps share them).
 * @typedef {{ list: Layer[], active: number, background: { color: string, hidden: boolean } }} Layers `list`: the lowest one first
 */

/** Null: a plain picture. @returns {Layers | null} */
const get_layers = () => current_history_node?.layers ?? null;
/** The same with another snapshot of the active layer. @param {Layers} layers @param {PictureSnapshot} picture @returns {Layers} */
const with_active = (layers, picture) => ({ ...layers, list: layers.list.map((layer, i) => (i === layers.active ? { ...layer, picture } : layer)) });
/** Gives a step its picture: that of the active layer. @param {HistoryNode} node @param {PictureSnapshot} picture */
function set_picture(node, picture) {
	node.picture = picture;
	node.layers &&= with_active(node.layers, picture);
}

/** Nothing was ever drawn on it. @param {PictureSnapshot} picture */
const is_empty = ({ base, image, width }) => !base && image.width === 1 && width > 1;

// #region The whole picture
/** The flattened picture. @type {PixelCanvas | null} */
let flat = null;
/** What it was made of. @type {Layers | null} */
let flat_of = null;
/** Where the active layer has changed since, outside of the history. @type {PictureBox | null} */
let touched = null;
/** One layer alone, for as long as it is drawn with others. @type {PixelCanvas | null} */
let alone = null;

/** For what changes `main_canvas` before there is a step for it. @param {PictureBox | null} box */
function touch_layer(box) {
	if (flat) {
		touched = union(touched, box);
	}
}

/** A scratch canvas is a multiple of this wide and high (px), and may be one more than it has to be. */
const ROOM = 128;
/**
 * Makes a scratch canvas big enough, with a clear part of that size at its top left. (Beside it can be something
 * from before.) WHY in steps: the part that is drawn anew is a little bigger or smaller in every frame of a stroke,
 * and each other size was another piece of the graphics card's memory.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 */
function make_room(ctx, width, height) {
	const { canvas } = ctx;
	const fits = (/** @type {number} */ has, /** @type {number} */ needs) => has >= needs && has < needs + 2 * ROOM;
	if (fits(canvas.width, width) && fits(canvas.height, height)) {
		ctx.clearRect(0, 0, width, height);
	} else {
		canvas.width = Math.ceil(width / ROOM) * ROOM;
		canvas.height = Math.ceil(height / ROOM) * ROOM;
	}
}
/**
 * Draws a part of all layers that are not hidden, the lowest first, over the background.
 * @param {CanvasRenderingContext2D} ctx its origin is the picture's
 * @param {PictureBox} box whole pixels
 * @param {(ctx: PixelContext) => void} [draw_over_active] what is being drawn, or lies open on the active layer
 */
function draw_layers(ctx, { x1, y1, x2, y2 }, draw_over_active) {
	const { list, active, background } = get_layers();
	const [width, height] = [x2 - x1, y2 - y1];
	if (width <= 0 || height <= 0) {
		return;
	}
	if (!background.hidden) {
		ctx.fillStyle = background.color;
		ctx.fillRect(x1, y1, width, height);
	}
	list.forEach(({ picture, hidden }, i) => {
		if (hidden) {
			return;
		}
		if (i === active && !draw_over_active) {
			ctx.drawImage(main_canvas, x1, y1, width, height, x1, y1, width, height);
			return;
		}
		if (i !== active && !picture.base) {
			if (!is_empty(picture)) {
				ctx.drawImage(picture.image, x1, y1, width, height, x1, y1, width, height);
			}
			return;
		}
		// WHY apart: a snapshot in parts clears what it draws over, and so does the eraser.
		// (Hardly bigger than the box: the tools' previews do as much as fits on it.)
		alone ??= make_canvas(1, 1);
		make_room(alone.ctx, width, height);
		alone.ctx.save();
		alone.ctx.translate(-x1, -y1);
		if (i === active) {
			alone.ctx.drawImage(main_canvas, x1, y1, width, height, x1, y1, width, height);
			draw_over_active(alone.ctx);
		} else {
			draw_part_of_snapshot(alone.ctx, picture, { x1, y1, x2, y2 });
		}
		alone.ctx.restore();
		ctx.drawImage(alone, 0, 0, width, height, x1, y1, width, height);
	});
}

/**
 * What changed between two states of all layers; undefined: too much to tell.
 * @param {Layers} before
 * @param {Layers} now
 */
function layers_changed(before, now) {
	if (before.list.length !== now.list.length || before.background !== now.background || before.list.some(({ hidden }, i) => hidden !== now.list[i].hidden)) {
		return undefined;
	}
	/** @type {PictureBox | null | undefined} */
	let box = null;
	for (const [i, { picture }] of now.list.entries()) {
		const changed = changed_between(before.list[i].picture, picture);
		if (changed === undefined) {
			return undefined;
		}
		box = union(box, changed);
	}
	return box;
}

/**
 * The picture as a whole: read it, never draw on it, and do not keep it (the next change shows in it).
 * @returns {PixelCanvas}
 */
function whole_canvas() {
	const layers = get_layers();
	if (!layers) {
		free_canvas(flat);
		free_canvas(alone);
		flat = flat_of = alone = touched = null;
		return main_canvas;
	}
	const { width, height } = main_canvas;
	let box = flat && flat.width === width && flat.height === height ? layers_changed(flat_of, layers) : undefined;
	if (box !== undefined) {
		box = union(box, touched);
	}
	if (!flat || flat.width !== width || flat.height !== height) {
		flat ??= make_canvas(1, 1);
		flat.width = width;
		flat.height = height;
	}
	flat_of = layers;
	touched = null;
	if (box !== null) {
		const { x1, y1, x2, y2 } = box ?? { x1: 0, y1: 0, x2: width, y2: height };
		const part = { x1: Math.max(0, x1), y1: Math.max(0, y1), x2: Math.min(width, x2), y2: Math.min(height, y2) };
		flat.ctx.clearRect(part.x1, part.y1, part.x2 - part.x1, part.y2 - part.y1);
		draw_layers(flat.ctx, part);
	}
	return flat;
}
// #endregion

/**
 * Does the same to every layer, one after the other on `main_canvas`: what changes the size of the
 * picture. For the callback of undoable().
 * @param {() => void} change draws on `main_canvas`, or gives it another size
 * @returns {Layers | null} for the new step; its active layer is still to come from `main_canvas`
 */
function change_every_layer(change) {
	const layers = get_layers();
	if (!layers) {
		change();
		return null;
	}
	// WHY a copy, not its snapshot: what an open selection leaves out is only on the canvas.
	const active = make_canvas(main_canvas);
	let pictures;
	try {
		pictures = layers.list.map(({ picture }, i) => {
			if (i === layers.active || is_empty(picture)) {
				return null;
			}
			draw_snapshot(main_canvas.ctx, picture);
			change();
			return take_snapshot();
		});
		main_canvas.ctx.copy(active);
		change();
	} catch (error) {
		main_canvas.ctx.copy(active); // (e.g. no memory: nothing has changed)
		throw error;
	} finally {
		free_canvas(active);
	}
	const empty = empty_picture(main_canvas.width, main_canvas.height);
	return { ...layers, list: layers.list.map((layer, i) => ({ ...layer, picture: pictures[i] ?? empty })) };
}

/** The layers as they are; a plain picture counts as one. @returns {Layers} */
const layers_or_one = () => get_layers() ?? {
	list: [{ picture: current_history_node.picture, hidden: false }],
	active: 0,
	background: { color: "#ffffff", hidden: transparency },
};

export { change_every_layer, draw_layers, get_layers, is_empty, layers_or_one, make_room, set_picture, touch_layer, whole_canvas, with_active };
