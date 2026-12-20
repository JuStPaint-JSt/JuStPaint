#!/usr/bin/env node
// Dev-only: the 3000x2000 test picture of docs/MEASURE.md (D-040).
// Usage: node scripts/make-test-image.mjs <out.png>
// Deterministic (same bytes every run, so its SHA-256 identifies it): color
// gradients with a grid of circles, so every app decodes a full-color,
// photo-sized picture. Plain RGB PNG, no metadata, Node's zlib only.
import { writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

const [out] = process.argv.slice(2);
if (!out) {
	console.error("usage: node scripts/make-test-image.mjs <out.png>");
	process.exit(1);
}
const W = 3000;
const H = 2000;
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
	const row = y * (W * 3 + 1); // byte 0: filter type 0 (none)
	for (let x = 0; x < W; x++) {
		const cx = (x % 200) - 100;
		const cy = (y % 200) - 100;
		const ring = cx * cx + cy * cy < 70 * 70;
		const i = row + 1 + x * 3;
		raw[i] = ring ? 255 - ((x * 255) / W | 0) : (x * 255) / W | 0;
		raw[i + 1] = ring ? 255 - ((y * 255) / H | 0) : (y * 255) / H | 0;
		raw[i + 2] = ((x + y) * 255) / (W + H) | 0;
	}
}
/** @param {string} type @param {Buffer} data */
const chunk = (type, data) => {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, crc]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(W, 0);
header.writeUInt32BE(H, 4);
header[8] = 8; // bit depth
header[9] = 2; // color type: RGB
writeFileSync(out, Buffer.concat([
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	chunk("IHDR", header),
	chunk("IDAT", deflateSync(raw, { level: 9 })),
	chunk("IEND", Buffer.alloc(0)),
]));
console.log(`${out}: ${W}x${H}`);
