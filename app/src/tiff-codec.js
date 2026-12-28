// @ts-check
/* global UTIF */
// TIFF through UTIF.js. WHY a module of its own: loaded on first use
// (D-048), and UTIF.js is never used without the guards below (D-049).
import { load_script } from "./helpers.js";

/** Bytes per value of each TIFF field type. */
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
/** Far more directories (pages, thumbnails, metadata) than a real file has. */
const MAX_DIRECTORIES = 10000;

let guarded = false;
/** Directories read since the last decode() call. */
let directories = 0;
async function load_utif() {
	await load_script("lib/UTIF.js");
	if (guarded) {
		return;
	}
	guarded = true;
	const read_directory = UTIF._readIFD;
	// WHY: UTIF.js trusts the number of values each field claims, and the
	// place of the next directory. One damaged byte made it read 4 billion
	// values, or the same directory for ever: a tab frozen for good.
	UTIF._readIFD = (/** @type {any} */ bin, /** @type {Uint8Array} */ data, /** @type {number} */ offset, /** @type {any[]} */ ...rest) => {
		if (++directories > MAX_DIRECTORIES) {
			throw new Error("TIFF directories never end");
		}
		const entries = bin.readUshort(data, offset);
		for (let at = offset + 2; at < offset + 2 + entries * 12; at += 12) {
			const type = bin.readUshort(data, at + 2);
			const values = bin.readUint(data, at + 4);
			if (values * (TYPE_SIZES[type] ?? 0) > data.length) {
				throw new Error("TIFF field is larger than the file");
			}
		}
		return read_directory(bin, data, offset, ...rest);
	};
}

/**
 * The biggest page of a TIFF file, and whether that is not all of it.
 * @param {ArrayBuffer} file
 * @param {(width: number, height: number) => void} check_size throws when the picture is too big
 * @returns {Promise<{ image_data: ImageData, has_more: boolean }>}
 */
async function decode_tiff(file, check_size) {
	await load_utif();
	// (Based on UTIF.bufferToURI. IFD: image file directory, a page.)
	directories = 0;
	const directories_found = UTIF.decode(file);
	const pages = directories_found.concat(directories_found[0].subIFD ?? []);
	let page = pages[0];
	let biggest = 0;
	for (const candidate of pages) {
		if (candidate.t258 == null || candidate.t258.length < 3) {
			continue;
		}
		const area = candidate.t256 * candidate.t257;
		if (area > biggest) {
			biggest = area;
			page = candidate;
		}
	}
	check_size(Number(page.t256?.[0]), Number(page.t257?.[0]));
	// WHY refused: UTIF.js makes garbage of them, without an error.
	const has_planes = page.t284?.[0] === 2 && (page.t277?.[0] ?? 1) > 1;
	const has_predicted_tiles = page.t322 !== undefined && page.t317?.[0] === 2 && page.t322[0] !== page.t256[0];
	if (has_planes || has_predicted_tiles) {
		throw new Error("This kind of TIFF is not supported");
	}
	UTIF.decodeImage(file, page, directories_found);
	const rgba = UTIF.toRGBA8(page);
	return { image_data: new ImageData(new Uint8ClampedArray(rgba.buffer), page.width, page.height), has_more: pages.length > 1 };
}

/**
 * @param {ImageData} image_data
 * @returns {Promise<ArrayBuffer>}
 */
async function encode_tiff({ data, width, height }) {
	await load_utif();
	return UTIF.encodeImage(data.buffer, width, height, { t305: ["JuStPaint (UTIF.js)"] });
}

export { decode_tiff, encode_tiff };
