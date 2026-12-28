// @ts-check
// Paint project files (.paint): what Windows 11 Paint keeps layers in (D-098). Such a file is a HEIF (ISO
// 23008-12) without a video codec: each layer is an uncompressed picture (ISO 23001-17), deflated, and an
// "overlay" item lays them over the color of the background. Loaded on first use.
// This module is its own Worker, too: there the pixels of the layers are packed and unpacked.

/**
 * The lowest layer first; `image` null: nothing is on it.
 * @typedef {{ width: number, height: number, background: { color: string, hidden: boolean }, active: number, list: { image: ImageBitmap | null, hidden: boolean }[] }} PaintProject
 */

const text = new TextDecoder("latin1");
/** @param {unknown} condition @returns {asserts condition} */
function check(condition) {
	if (!condition) {
		throw new Error("this is not a Paint project, or it is damaged");
	}
}
/**
 * What a project may have at most; checked before one is saved, too, so that every file opens again. WHY: a
 * file of a few KB can claim any number of layers, and of pixels. (Layers with nothing on them take no memory.)
 */
const MAX_LAYERS = 1000;
const MAX_PIXELS = 4 * 16384 * 16384; // 4 GB

// #region Reading
/** The boxes between two places. @param {DataView} view @param {number} from @param {number} to */
function* boxes(view, from, to) {
	let count = 0;
	for (let at = from; at + 8 <= to;) {
		check(++count <= 2 * MAX_LAYERS);
		let size = view.getUint32(at);
		let start = at + 8;
		if (size === 1) {
			size = Number(view.getBigUint64(start));
			start += 8;
		} else if (size === 0) {
			size = to - at;
		}
		check(size >= start - at && at + size <= to);
		yield { type: text.decode(new Uint8Array(view.buffer, at + 4, 4)), start, end: at + size };
		at += size;
	}
}
/**
 * Reads numbers one after the other. WHY it stops at the end of its box: many small ones, each with a long list
 * that goes on in the next ones, would take minutes.
 * @param {DataView} view @param {number} at @param {number} end
 */
const reader = (view, at, end) => ({
	/** @param {number} bytes */
	number(bytes) {
		check(at + bytes <= end);
		let value = 0;
		for (let i = 0; i < bytes; i++) {
			value = value * 256 + view.getUint8(at++);
		}
		return value;
	},
	/** @param {number} bytes */
	skip(bytes) { at += bytes; },
});

/** Our own box: what Paint keeps in no file. It leaves the box out when it saves the project itself, so it never is out of date. */
const NOTE = "JuStPaint-layers";
/**
 * Which layers were hidden, and which was the active one.
 * @param {string} json
 * @param {number} count
 * @returns {{ active: number, hidden: number[] }}
 */
function read_note(json, count) {
	const plain = { active: count - 1, hidden: [] }; // (as Paint opens it)
	try {
		const { active, hidden } = JSON.parse(json);
		return Number.isInteger(active) && active >= 0 && active < count && Array.isArray(hidden) && hidden.length <= count ? { active, hidden } : plain;
	} catch {
		return plain;
	}
}

/**
 * What a file has in it; the layers are still packed.
 * @param {ArrayBuffer} file
 * @param {(width: number, height: number) => void} check_size throws if a picture is too big
 */
function read_file(file, check_size) {
	const view = new DataView(file);
	/** @type {Map<number, { type: string, method: number, extents: [number, number][], properties: number[], parts: number[] }>} */
	const items = new Map();
	/** @param {number} id */
	const item = (id) => {
		if (!items.has(id)) {
			items.set(id, { type: "", method: 0, extents: [], properties: [], parts: [] });
		}
		return items.get(id);
	};
	/** @type {{ type: string, start: number, end: number }[]} */
	let properties = [];
	let primary = 0;
	let idat = 0;

	const top = [...boxes(view, 0, file.byteLength)];
	const meta = top.find(({ type }) => type === "meta");
	check(meta);
	for (const { type, start, end } of boxes(view, meta.start + 4, meta.end)) {
		const read = reader(view, start, end);
		const version = view.getUint8(start);
		if (type === "pitm") {
			read.skip(4);
			primary = read.number(version ? 4 : 2);
		} else if (type === "idat") {
			idat = start;
		} else if (type === "iinf") {
			for (const entry of boxes(view, start + (version ? 8 : 6), end)) {
				const wide = view.getUint8(entry.start) > 2;
				const id = reader(view, entry.start + 4, entry.end).number(wide ? 4 : 2);
				item(id).type = text.decode(new Uint8Array(file, entry.start + (wide ? 10 : 8), 4));
			}
		} else if (type === "iloc") {
			read.skip(4);
			const sizes = read.number(2);
			const [offset_size, length_size, base_size, index_size] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
			let count = read.number(version < 2 ? 2 : 4);
			check(length_size && count <= 2 * MAX_LAYERS);
			for (; count > 0; count--) {
				const place = item(read.number(version < 2 ? 2 : 4));
				check(!place.extents.length); // (each item once, here and below)
				place.method = version ? read.number(2) & 15 : 0;
				read.skip(2);
				const base = read.number(base_size);
				let left = read.number(2);
				check(left <= 100); // (Paint: one)
				for (; left > 0; left--) {
					read.skip(index_size);
					const offset = base + read.number(offset_size);
					place.extents.push([offset, read.number(length_size)]);
				}
			}
		} else if (type === "iref") {
			const wide = version ? 4 : 2;
			for (const reference of boxes(view, start + 4, end)) {
				if (reference.type === "dimg") {
					const list = reader(view, reference.start, reference.end);
					const { parts } = item(list.number(wide));
					let left = list.number(2);
					check(!parts.length && left <= MAX_LAYERS);
					for (; left > 0; left--) {
						parts.push(list.number(wide));
					}
				}
			}
		} else if (type === "iprp") {
			for (const box of boxes(view, start, end)) {
				if (box.type === "ipco") {
					properties = [...boxes(view, box.start, box.end)];
				} else if (box.type === "ipma") {
					const list = reader(view, box.start + 4, box.end);
					const is_wide = view.getUint8(box.start + 3) & 1;
					let count = list.number(4);
					check(count <= 2 * MAX_LAYERS);
					for (; count > 0; count--) {
						const of = item(list.number(view.getUint8(box.start) ? 4 : 2)).properties;
						check(!of.length);
						for (let left = list.number(1); left > 0; left--) {
							of.push(is_wide ? list.number(2) & 0x7fff : list.number(1) & 0x7f);
						}
					}
				}
			}
		}
	}

	let taken = 0;
	/** @param {number} id */
	const data_of = (id) => {
		const { method, extents } = item(id);
		// (Each byte once: a small file could name the same ones again and again.)
		taken += extents.reduce((sum, [, length]) => sum + length, 0);
		check(taken <= file.byteLength);
		const parts = extents.map(([offset, length]) => {
			const from = offset + (method === 1 ? idat : 0);
			check(from + length <= file.byteLength);
			return new Uint8Array(file, from, length);
		});
		return parts.length === 1 ? parts[0] : join(...parts);
	};
	/** @param {number} id @param {string} type */
	const property = (id, type) => item(id).properties.map((i) => properties[i - 1]).find((box) => box?.type === type);
	/** @param {number} id @returns {[number, number]} */
	const size_of = (id) => {
		const box = property(id, "ispe");
		check(box);
		return [view.getUint32(box.start + 4), view.getUint32(box.start + 8)];
	};

	const [width, height] = size_of(primary);
	check(width && height);
	check_size(width, height);
	/** One layer, still packed. @param {number} id */
	const read_layer = (id) => {
		check(item(id).type === "unci" && size_of(id).join() === [width, height].join());
		const [how, channels, zip] = ["uncC", "cmpd", "cmpC"].map((type) => property(id, type));
		check(how && channels);
		// Four channels of 8 bits, pixel by pixel, in one of two orders: Paint writes blue, green, red, alpha.
		const read = reader(view, how.start + 8, how.end);
		check(read.number(4) === 4);
		const order = Array.from({ length: 4 }, () => {
			const index = read.number(2);
			check(read.number(3) === 0x070000);
			return view.getUint16(channels.start + 4 + 2 * index) - 4; // (4 to 7: red, green, blue, alpha)
		}).join();
		check(order === "2,1,0,3" || order === "0,1,2,3");
		check(read.number(2) === 1); // (not subsampled; interleaved)
		read.skip(2);
		check([0, 4].includes(read.number(4)) && [1, 2, 3, 4].every(() => read.number(4) === 0));
		check(!zip || text.decode(new Uint8Array(file, zip.start + 4, 4)) === "defl");
		return { bytes: data_of(id), is_zipped: Boolean(zip), is_bgra: order === "2,1,0,3" };
	};

	if (item(primary).type === "unci") {
		return { width, height, background: { color: "#ffffff", hidden: false }, active: 0, hidden: [], layers: [read_layer(primary)] };
	}
	check(item(primary).type === "iovl");
	const { parts } = item(primary);
	check(parts.length && new Set(parts).size === parts.length);
	const overlay = data_of(primary);
	const read = reader(new DataView(overlay.buffer, overlay.byteOffset, overlay.length), 1, overlay.length);
	const wide = read.number(1) & 1 ? 4 : 2;
	const [red, green, blue, alpha] = [1, 2, 3, 4].map(() => read.number(2) >> 8);
	read.skip(2 * wide);
	parts.forEach(() => { check(read.number(wide) === 0 && read.number(wide) === 0); }); // (none beside its place)
	const note = top.find(({ type, start, end }) => type === "uuid" && end - start > 16 && text.decode(new Uint8Array(file, start, 16)) === NOTE);
	return {
		width,
		height,
		background: { color: `#${[red, green, blue].map((v) => v.toString(16).padStart(2, "0")).join("")}`, hidden: alpha === 0 },
		...read_note(note ? text.decode(new Uint8Array(file, note.start + 16, note.end - note.start - 16)) : "", parts.length),
		layers: parts.map(read_layer),
	};
}
// #endregion

// #region Writing: byte for byte what Paint writes, but for the deflated pixels
/** @param {number} bytes @param {number} value */
const number = (bytes, value) => Uint8Array.from({ length: bytes }, (_, i) => Math.floor(value / 256 ** (bytes - 1 - i)) % 256);
/** @param {string} digits */
const hex = (digits) => Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16));
/** @param {string} letters */
const ascii = (letters) => Uint8Array.from(letters, (c) => c.charCodeAt(0));
/** @param {...Uint8Array} parts */
function join(...parts) {
	const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
	parts.reduce((at, part) => { whole.set(part, at); return at + part.length; }, 0);
	return whole;
}
/** @param {string} type @param {...Uint8Array} parts */
const box = (type, ...parts) => {
	const body = join(...parts);
	return join(number(4, body.length + 8), ascii(type), body);
};

/** Exif: 96 dots per inch across and down, as Paint writes them. */
const RESOLUTION = hex("0000000049492a000800000002001a010c0001000000260000001b010c00010000002e0000000000000000000000000058400000000000005840");
/**
 * @param {{ width: number, height: number, background: { color: string, hidden: boolean }, active: number, hidden: number[] }} project
 * @param {Uint8Array<ArrayBuffer>[]} zipped the pixels of each layer, see pack()
 * @returns {Blob}
 */
function write_file({ width, height, background, active, hidden }, zipped) {
	const count = zipped.length;
	const zero = number(4, 0);
	// (16 bits each, as Paint makes them of 8: 0xfd is 0xfd00, only 0xff is 0xffff.)
	const color = [1, 3, 5].map((at) => parseInt(background.color.slice(at, at + 2), 16)).map((v) => number(2, v === 255 ? 0xffff : v * 256));
	const overlay = join(number(2, 0), ...color, number(2, background.hidden ? 0 : 0xffff), number(2, width), number(2, height), new Uint8Array(4 * count));
	/** @param {number} id @param {string} type @param {boolean} [is_hidden] */
	const entry = (id, type, is_hidden = false) => box("infe", hex(is_hidden ? "02000001" : "02000000"), number(2, id), number(2, 0), ascii(`${type}\0`));
	/** @param {number} first where the first layer's pixels will be */
	const make_meta = (first) => {
		let at = first;
		const places = zipped.map(({ length }, i) => {
			const place = join(number(2, i + 1), number(4, 0), number(2, 1), number(4, at), number(4, length));
			at += length;
			return place;
		});
		places.push(join(number(2, count + 1), number(2, 1), number(2, 0), number(2, 1), zero, number(4, overlay.length)));
		places.push(join(number(2, count + 2), number(4, 0), number(2, 1), number(4, at), number(4, RESOLUTION.length)));
		return box("meta", zero,
			box("hdlr", zero, zero, ascii("pict"), new Uint8Array(13)),
			box("pitm", zero, number(2, count + 1)),
			box("iinf", zero, number(2, count + 2), ...zipped.map((_, i) => entry(i + 1, "unci")), entry(count + 1, "iovl"), entry(count + 2, "Exif", true)),
			box("iloc", hex("010000004400"), number(2, count + 2), ...places),
			box("iprp",
				box("ipco",
					box("cmpC", zero, ascii("defl"), number(1, 0)),
					box("ispe", zero, number(4, width), number(4, height)),
					box("colr", ascii("nclx"), hex("0001000d000080")), // sRGB
					box("cmpd", number(4, 4), hex("0004000500060007")), // red, green, blue, alpha
					// Blue, green, red, alpha: 8 bits each, pixel by pixel.
					box("uncC", zero, ascii("gene"), number(4, 4), hex("0002070000000107000000000700000003070000"), hex("00010000"), new Uint8Array(20)),
					box("pixi", zero, hex("0408080808"))),
				box("ipma", zero, number(4, count + 1), ...zipped.map((_, i) => join(number(2, i + 1), hex("06810203848506"))), number(2, count + 1), hex("020206"))),
			box("iref", zero, box("dimg", number(2, count + 1), number(2, count), ...zipped.map((_, i) => number(2, i + 1))), box("cdsc", number(2, count + 2), number(2, 1), number(2, count + 1))),
			box("idat", overlay));
	};
	const type = box("ftyp", ascii("mif1"), zero, ascii("mif1gcmiisoamiaf"));
	const free = box("free", new Uint8Array(56)); // (as Paint)
	const first = type.length + make_meta(0).length + free.length + 8;
	const size = zipped.reduce((sum, { length }) => sum + length, 8 + RESOLUTION.length);
	if (first + size > 0xffffffff) {
		throw new Error("the file would be bigger than 4 GB");
	}
	const note = hidden.length || active !== count - 1 ? [box("uuid", ascii(NOTE), ascii(JSON.stringify({ active, hidden })))] : [];
	return new Blob([type, make_meta(first), free, number(4, size), ascii("mdat"), ...zipped, RESOLUTION, ...note]);
}
// #endregion

// #region The pixels of a layer, in the Worker
/** Turns RGBA into BGRA, and back. @param {Uint8Array | Uint8ClampedArray} bytes */
function swap_red_and_blue({ buffer, byteOffset, length }) {
	const pixels = new Uint32Array(buffer, byteOffset, length / 4);
	for (let i = 0; i < pixels.length; i++) {
		const v = pixels[i];
		pixels[i] = (v & 0xff00ff00) | ((v >>> 16) & 0xff) | ((v & 0xff) << 16);
	}
}
/** @param {Uint8Array<ArrayBuffer>} bytes */
const deflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
/** @param {Uint8Array<ArrayBuffer>} bytes @param {number} size what has to come out: a small file can hold a very big one */
async function inflate(bytes, size) {
	const out = new Uint8Array(size);
	let at = 0;
	const chunks = /** @type {ReadableStream<Uint8Array>} */ (new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).getReader();
	for (let chunk = await chunks.read(); !chunk.done; chunk = await chunks.read()) {
		check(at + chunk.value.length <= size);
		out.set(chunk.value, at);
		at += chunk.value.length;
	}
	check(at === size);
	return out;
}

/** @param {{ bitmap: ImageBitmap | null, width: number, height: number }} layer without a bitmap: nothing is on it */
function pack({ bitmap, width, height }) {
	if (!bitmap) {
		return deflate(new Uint8Array(width * height * 4));
	}
	const ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();
	const { data } = ctx.getImageData(0, 0, width, height);
	swap_red_and_blue(data);
	return deflate(new Uint8Array(/** @type {ArrayBuffer} */ (data.buffer)));
}
/** @param {{ bytes: Uint8Array<ArrayBuffer>, is_zipped: boolean, is_bgra: boolean, width: number, height: number }} layer @returns {Promise<ImageBitmap | null>} */
async function unpack({ bytes, is_zipped, is_bgra, width, height }) {
	const size = width * height * 4;
	check(is_zipped || bytes.length === size);
	const pixels = is_zipped ? await inflate(bytes, size) : bytes;
	if (new Uint32Array(pixels.buffer).every((pixel) => pixel >>> 24 === 0)) {
		return null;
	}
	if (is_bgra) {
		swap_red_and_blue(pixels);
	}
	return createImageBitmap(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height));
}

if (!globalThis.document) {
	globalThis.onmessage = async ({ data }) => {
		try {
			const result = await work(data);
			/** @type {any} */ (globalThis).postMessage({ result }, result ? [result instanceof ImageBitmap ? result : result.buffer] : []);
		} catch (error) {
			globalThis.postMessage({ error: String(error?.message ?? error) });
		}
	};
}
/** @param {any} message for one of the two above */
const work = (message) => ("bytes" in message ? unpack(message) : pack(message));
/**
 * Lets Workers do it, three layers at once: one of 20 million pixels takes a second or two, and the app would stand still.
 * @param {(() => { message: object, transfer: Transferable[] } | Promise<{ message: object, transfer: Transferable[] }>)[]} jobs each made ready only when its turn comes: it is a whole picture in memory
 * @param {(result: any) => void} [look_at] throws to stop it all
 * @returns {Promise<any[]>}
 */
async function in_workers(jobs, look_at = () => { }) {
	// (WHY not from the file itself: that would be a reason to look for a new version, D-083.)
	const url = URL.createObjectURL(new Blob([`import ${JSON.stringify(import.meta.url)};`], { type: "text/javascript" }));
	const workers = Array.from({ length: Math.min(jobs.length, 3) }, () => new Worker(url, { type: "module" }));
	/** @type {any[]} */
	const results = [];
	let next = 0;
	const all_done = Promise.all(workers.map(async (worker) => {
		while (next < jobs.length) {
			const i = next++;
			const { message, transfer } = await jobs[i]();
			results[i] = await new Promise((resolve, reject) => {
				worker.onmessage = ({ data }) => {
					if (data.error) {
						reject(new Error(data.error));
					} else {
						resolve(data.result);
					}
				};
				worker.postMessage(message, transfer);
			});
			look_at(results[i]);
		}
		return true;
	}));
	// (From the start: one that cannot start says so while the first layer is still made ready.)
	const failed = new Promise((resolve) => {
		for (const worker of workers) {
			worker.onerror = (event) => {
				event.preventDefault();
				resolve(false);
			};
		}
	});
	try {
		if (!await Promise.race([all_done, failed])) {
			// WHY: a drawing must not be lost for that. The window stands still meanwhile.
			window.console?.log("Doing without Workers");
			all_done.catch(() => { });
			next = jobs.length;
			results.length = 0;
			for (const job of jobs) {
				const result = await work((await job()).message);
				look_at(result);
				results.push(result);
			}
		}
	} finally {
		workers.forEach((worker) => { worker.terminate(); });
		URL.revokeObjectURL(url);
	}
	return results;
}
// #endregion

/**
 * @param {ArrayBuffer} file
 * @param {(width: number, height: number) => void} check_size throws if a picture is too big
 * @returns {Promise<PaintProject>}
 */
async function open_project(file, check_size) {
	const { width, height, background, active, hidden, layers } = read_file(file, check_size);
	let pixels = 0;
	const images = await in_workers(layers.map((layer) => () => {
		const bytes = layer.bytes.slice();
		return { message: { ...layer, bytes, width, height }, transfer: [bytes.buffer] };
	}), (image) => {
		pixels += image ? width * height : 0;
		check(pixels <= MAX_PIXELS);
	});
	return { width, height, background, active, list: images.map((image, i) => ({ image, hidden: hidden.includes(i) })) };
}

/**
 * Throws if there are more layers than a project may have here.
 * @param {boolean[]} has_picture for each layer
 * @param {number} width
 * @param {number} height
 */
function check_layers(has_picture, width, height) {
	if (has_picture.length > MAX_LAYERS || has_picture.filter(Boolean).length * width * height > MAX_PIXELS) {
		throw new RangeError("too many layers of this size");
	}
}

/**
 * @param {Omit<PaintProject, "list"> & { list: { get_image: (() => Promise<ImageBitmap>) | null, hidden: boolean }[] }} project
 * @returns {Promise<Blob>}
 */
async function make_project({ width, height, background, active, list }) {
	check_layers(list.map(({ get_image }) => Boolean(get_image)), width, height);
	const zipped = await in_workers(list.map(({ get_image }) => async () => {
		const bitmap = get_image && await get_image();
		return { message: { bitmap, width, height }, transfer: bitmap ? [bitmap] : [] };
	}));
	return write_file({ width, height, background, active, hidden: list.flatMap(({ hidden }, i) => (hidden ? [i] : [])) }, zipped);
}

export { check_layers, make_project, open_project, read_file, write_file };
