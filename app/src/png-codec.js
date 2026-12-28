// @ts-check
/* global pako, UPNG */
// PNG through UPNG.js: saving, packed by the browser's own deflate (D-086 Am. 1), and with
// pako opening the damaged files the browser itself refuses. WHY a module of its own: loaded
// on first use (D-048), and UPNG.js is never used without the guards below.
import { load_script } from "./helpers.js";

// WHY: UPNG.js's own inflater loops forever on a broken deflate stream, so a
// truncated or corrupt PNG froze the tab for good (D-030, audit A1). pako,
// which UPNG.js needs anyway, throws instead. Raw inflate like UPNG's (zlib
// header and Adler-32 unchecked). Overriding from here keeps lib/UPNG.js
// unedited.
// The output is capped, like UPNG's fixed-size buffer was: bytes past
// max_length are ignored, so a deflate bomb (a few MB inflating to GBs)
// cannot run the tab out of memory.
const PNG_INFLATE_LIMIT_REACHED = new Error("limit reached");
/**
 * @param {Uint8Array} data - raw deflate data
 * @param {number} max_length
 * @returns {Uint8Array}
 */
function inflate_png_data(data, max_length) {
	const inflator = new pako.Inflate({ raw: true });
	/** @type {Uint8Array[]} */
	const chunks = [];
	let length = 0;
	inflator.onData = (/** @type {Uint8Array} */ chunk) => { // pako allocates a new buffer per chunk
		const kept = chunk.subarray(0, max_length - length);
		chunks.push(kept);
		length += kept.length;
		if (length >= max_length) {
			throw PNG_INFLATE_LIMIT_REACHED; // stops pako; caught below
		}
	};
	try {
		inflator.push(data, true);
	} catch (error) {
		if (error !== PNG_INFLATE_LIMIT_REACHED) {
			throw error;
		}
	}
	if (length < max_length) {
		if (inflator.err) {
			throw new Error(`PNG image data is damaged (${inflator.msg})`);
		}
		if (!inflator.ended) {
			throw new Error("PNG image data is truncated");
		}
	}
	const inflated = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		inflated.set(chunk, offset);
		offset += chunk.length;
	}
	return inflated;
}

const ADAM7_PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]; // [x, y, x step, y step]
let guarded = false;
async function load_upng() {
	await load_script("lib/UPNG.js");
	if (guarded) {
		return;
	}
	guarded = true;
	// Used by UPNG for compressed metadata (iCCP, zTXt, iTXt); never more than 16 MiB.
	UPNG.inflateRaw = (/** @type {Uint8Array} */ data) => inflate_png_data(data, 16 * 1024 * 1024);
	// WHY: a PNG whose header claims a huge size (a damaged IHDR) but holds a
	// few bytes of data made UPNG unfilter billions of missing pixels for
	// minutes. A valid PNG always holds the full image data, so less data than
	// the header needs is reported as a broken file before any of that work.
	// Same steps as UPNG.decode._decompress, plus that check and the cap.
	UPNG.decode._decompress = (/** @type {any} */ out, /** @type {Uint8Array} */ dd, /** @type {number} */ w, /** @type {number} */ h) => {
		const bpp = UPNG.decode._getBPP(out); // bits per pixel
		const row_bytes = (/** @type {number} */ width) => Math.ceil(width * bpp / 8) + 1; // + 1 filter-type byte
		let needed = row_bytes(w) * h;
		if (out.interlace == 1) {
			needed = 0;
			for (const [x, y, x_step, y_step] of ADAM7_PASSES) {
				const pass_w = Math.ceil((w - x) / x_step);
				const pass_h = Math.ceil((h - y) / y_step);
				if (pass_w > 0 && pass_h > 0) needed += row_bytes(pass_w) * pass_h;
			}
		}
		// NaN: no IHDR, or a color type / bit depth that does not exist.
		if (!Number.isFinite(needed)) {
			throw new Error("PNG header is damaged");
		}
		// The zlib stream without its 2-byte header and 4-byte Adler-32, as UPNG.decode._inflate does.
		const raw = out.tabs["CgBI"] ? dd : new Uint8Array(dd.buffer, 2, dd.length - 6);
		const data = inflate_png_data(raw, needed);
		if (data.length < needed) {
			throw new Error("PNG image data is truncated");
		}
		if (out.interlace == 0) return UPNG.decode._filterZero(data, out, 0, w, h);
		if (out.interlace == 1) return UPNG.decode._readInterlace(data, out);
		return data;
	};
}

/**
 * A PNG file of these pixels. UPNG.js makes it small: a palette for up to 256 colors, no alpha where all is opaque.
 * WHY not UPNG.encode(): it packs with pako, in JavaScript, several times slower than the browser's own deflate,
 * and never filters a big picture, which makes a photo up to a third bigger.
 * It is also the code of the Worker below: nothing from outside but UPNG (and pako, without a CompressionStream).
 * @param {ArrayBuffer} pixels RGBA
 * @param {number} width
 * @param {number} height
 * @returns {Promise<ArrayBuffer>}
 */
async function pack_png(pixels, width, height) {
	if (!self.CompressionStream) {
		return UPNG.encode([pixels], width, height);
	}
	const picture = UPNG.encode.compress([pixels], width, height, 0, [false, false, false, 0, false]); // (as UPNG.encode())
	const [frame] = picture.frames;
	/** @type {{ img: Uint8Array, bpp: number, bpl: number }} bytes of a pixel, bytes of a row */
	const { img, bpp, bpl } = frame;
	/** @param {Uint8Array} rows @param {number} filter PNG's: 0 none, 1 left, 2 up, 3 average, 4 Paeth */
	const pack = async (rows, filter) => {
		const count = rows.length / bpl;
		const filtered = new Uint8Array(rows.length + count);
		for (let y = 0; y < count; y++) {
			UPNG.encode._filterLine(filtered, rows, y, bpl, bpp, filter);
		}
		const { readable, writable } = new CompressionStream("deflate");
		const writer = writable.getWriter();
		writer.write(filtered);
		writer.close();
		return new Uint8Array(await new Response(readable).arrayBuffer());
	};
	// The filter that packs best: tried on all of a small picture, on 8 strips of 16 rows of a big one. (A palette takes none.)
	const filters = bpp === 1 ? [0] : [0, 1, 2, 3, 4];
	const STRIPS = 8, ROWS = 16;
	const is_small = filters.length === 1 || img.length <= 500000 || height <= STRIPS * ROWS;
	let sample = img;
	if (!is_small) {
		sample = new Uint8Array(STRIPS * ROWS * bpl);
		for (let i = 0; i < STRIPS; i++) {
			const from = Math.round(i * (height - ROWS) / (STRIPS - 1)) * bpl;
			sample.set(img.subarray(from, from + ROWS * bpl), i * ROWS * bpl);
		}
	}
	const packed = [];
	for (const filter of filters) {
		packed.push(await pack(sample, filter));
	}
	const sizes = packed.map(({ length }) => length);
	const best = sizes.indexOf(Math.min(...sizes));
	// (Strips say little about the rest where not much is drawn: none, as before, unless another is clearly better.)
	frame.cimg = is_small ? packed[best] : await pack(img, sizes[best] < sizes[0] * 0.9 ? best : 0);
	return UPNG.encode._main(picture, width, height);
}

/**
 * WHY a Worker (D-086): packing a photo of 3000x2000 took 0.5 to 1.4 s, and the app stood still. It
 * reads the pixels, too.
 * WHY not from a file: that would be a reason to look for a new version (D-083).
 * @param {PixelCanvas} canvas
 * @returns {Promise<ArrayBuffer>}
 */
async function encode_in_worker(canvas) {
	const bitmap = await createImageBitmap(canvas);
	const [pako_url, upng_url] = ["lib/pako-2.2.0.min.js", "lib/UPNG.js"].map((path) => new URL(path, document.baseURI).href);
	const script = `importScripts(...${JSON.stringify(self.CompressionStream ? [upng_url] : [pako_url, upng_url])});
		${pack_png}
		onmessage = async ({ data: bitmap }) => {
			try {
				const { width, height } = bitmap;
				const ctx = new OffscreenCanvas(width, height).getContext("2d");
				ctx.drawImage(bitmap, 0, 0);
				const file = await pack_png(ctx.getImageData(0, 0, width, height).data.buffer, width, height);
				postMessage(file, [file]);
			} catch (error) {
				postMessage(String(error));
			}
		};`;
	const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
	const worker = new Worker(url);
	URL.revokeObjectURL(url);
	// WHY: the Worker ends with the window, and the file would never come. (Before, the window waited, frozen.)
	const ask_first = (/** @type {Event} */ event) => { event.preventDefault(); };
	window.addEventListener("beforeunload", ask_first);
	try {
		return await new Promise((resolve, reject) => {
			worker.onmessage = ({ data }) => {
				if (typeof data === "string") {
					reject(new Error(data));
				} else {
					resolve(data);
				}
			};
			worker.onerror = (event) => {
				event.preventDefault();
				reject(new Error(event.message || "the Worker could not start"));
			};
			worker.postMessage(bitmap, [bitmap]);
		});
	} finally {
		window.removeEventListener("beforeunload", ask_first);
		worker.terminate();
	}
}

/**
 * @param {PixelCanvas} canvas nobody draws on it meanwhile
 * @returns {Promise<ArrayBuffer>}
 */
async function encode_png(canvas) {
	try {
		return await encode_in_worker(canvas);
	} catch (error) {
		window.console?.log("Saving without a Worker:", error);
	}
	const { data, width, height } = canvas.ctx.getImageData(0, 0, canvas.width, canvas.height);
	await load_upng();
	return pack_png(data.buffer, width, height);
}

/**
 * @param {ArrayBuffer} file
 * @returns {Promise<ImageData>}
 */
async function decode_with_upng(file) {
	await load_upng();
	const decoded = UPNG.decode(file);
	const rgba = UPNG.toRGBA8(decoded)[0];
	return new ImageData(new Uint8ClampedArray(rgba), decoded.width, decoded.height);
}

export { decode_with_upng, encode_png, pack_png };
