// Malformed-file fuzzing (Phase 5 audit, security). Dev-only.
// Builds valid seed files in the page (PNG, JPEG, WEBP, BMP 1/4/8/24-bit,
// TIFF, palettes; and a project of Windows 11 Paint), then feeds the decoders truncated, byte-flipped and
// header-bombed copies. A broken file must end in a normal error (or a
// decoded image), never in a hang, a tab crash or an uncaught exception.
// The PRNG seed is fixed, but Brave farbles canvas readback, so the seed
// files (and the flipped positions) differ a little per run: keep a failing
// input with FUZZ_DUMP_HANGS. Passes since the A1/A2 fixes (D-030).
// Opt-in (~20 s): `FUZZ=1 npx playwright test fuzz`.
// Debug env: FUZZ_VERBOSE=1 (every case), FUZZ_ONLY=<text> (filter),
// FUZZ_DUMP=<file> (seed files as JSON), FUZZ_DUMP_HANGS=<dir> (hang inputs).
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { openApp } from "./helpers.js";

// ms. A real hang never ends; a damaged TIFF that declares billions of
// entries takes ~8 s and then errors out (accepted, AUDIT.md 12.2).
const CASE_TIMEOUT = 20_000;
const RANDOM_MUTATIONS = 40; // per seed

/* global encodeBMP, UTIF */

// Runs in the page: returns { name: [bytes...] } of valid seed files.
function makeSeeds(page) {
	return page.evaluate(async () => {
		// D-033: these libraries load on first use.
		const { load_script } = await import("/src/helpers.js");
		await Promise.all(["lib/bmp.js", "lib/UTIF.js", "lib/anypalette-0.6.0.js"].map(load_script));
		const canvas = document.createElement("canvas");
		canvas.width = 7;
		canvas.height = 5;
		const ctx = canvas.getContext("2d");
		const colors = ["#f00", "#0f0", "#00f", "#ff0", "#000", "#fff", "#808080"];
		for (let x = 0; x < 7; x++) {
			ctx.fillStyle = colors[x];
			ctx.fillRect(x, 0, 1, 5);
		}
		const toBytes = async (blobOrBuffer) => [...new Uint8Array(blobOrBuffer instanceof Blob ? await blobOrBuffer.arrayBuffer() : blobOrBuffer)];
		const blob = (type) => new Promise((resolve) => canvas.toBlob(resolve, type));
		const imageData = ctx.getImageData(0, 0, 7, 5);
		const text = (s) => [...new TextEncoder().encode(s)];
		// RIFF PAL (Microsoft palette): "RIFF" size "PAL " "data" size version count entries
		const riffPal = () => {
			const n = 3;
			const dataSize = 4 + n * 4;
			const b = new DataView(new ArrayBuffer(20 + dataSize));
			const ascii = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
			ascii(0, "RIFF"); b.setUint32(4, 12 + dataSize, true); ascii(8, "PAL "); ascii(12, "data");
			b.setUint32(16, dataSize, true); b.setUint16(20, 0x300, true); b.setUint16(22, n, true);
			[[255, 0, 0], [0, 255, 0], [0, 0, 255]].forEach(([r, g, bl], i) => {
				b.setUint8(24 + i * 4, r); b.setUint8(25 + i * 4, g); b.setUint8(26 + i * 4, bl);
			});
			return [...new Uint8Array(b.buffer)];
		};
		return {
			"png": await toBytes(await blob("image/png")),
			"jpeg": await toBytes(await blob("image/jpeg")),
			"webp": await toBytes(await blob("image/webp")),
			"bmp24": await toBytes(encodeBMP(imageData, 24)),
			"bmp8": await toBytes(encodeBMP(imageData, 8)),
			"bmp4": await toBytes(encodeBMP(imageData, 4)),
			"bmp1": await toBytes(encodeBMP(imageData, 1)),
			"tiff": await toBytes(UTIF.encodeImage(new Uint8Array(imageData.data.buffer), 7, 5)),
			"gpl": text("GIMP Palette\nName: test\nColumns: 3\n#\n255 0 0 red\n0 255 0 green\n0 0 255 blue\n"),
			"jasc.pal": text("JASC-PAL\r\n0100\r\n3\r\n255 0 0\r\n0 255 0\r\n0 0 255\r\n"),
			"riff.pal": riffPal(),
		};
	});
}

function mulberry32(seed) {
	return () => {
		seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function setU32(bytes, offset, value, littleEndian) {
	const copy = bytes.slice();
	const view = new DataView(new Uint8Array(copy).buffer);
	view.setUint32(offset, value >>> 0, littleEndian);
	return [...new Uint8Array(view.buffer)];
}
function setU16(bytes, offset, value) {
	const copy = bytes.slice();
	copy[offset] = value & 0xff;
	copy[offset + 1] = (value >> 8) & 0xff;
	return copy;
}

function mutations(name, seed, random) {
	const cases = [];
	for (const len of [0, 1, 2, 4, 8, 16, 32, 54, seed.length >> 1, seed.length - 1]) {
		if (len < seed.length) cases.push([`truncate ${len}`, seed.slice(0, len)]);
	}
	for (let i = 0; i < RANDOM_MUTATIONS; i++) {
		const copy = seed.slice();
		const flips = 1 + Math.floor(random() * 8);
		const at = [];
		for (let f = 0; f < flips; f++) {
			const pos = Math.floor(random() * copy.length);
			copy[pos] = Math.floor(random() * 256);
			at.push(pos);
		}
		cases.push([`flip ${at.join("/")}`, copy]);
	}
	const big = [0, 0xffffffff, 0x7fffffff, 0x10000, 30000];
	if (name.startsWith("bmp")) {
		for (const v of big) {
			cases.push([`bmp width ${v}`, setU32(seed, 18, v, true)]);
			cases.push([`bmp height ${v}`, setU32(seed, 22, v, true)]);
			cases.push([`bmp data offset ${v}`, setU32(seed, 10, v, true)]);
			cases.push([`bmp colors used ${v}`, setU32(seed, 46, v, true)]);
		}
		cases.push(["bmp 30000x30000", setU32(setU32(seed, 18, 30000, true), 22, 30000, true)]);
		for (const bpp of [0, 2, 3, 16, 32, 64, 0xffff]) cases.push([`bmp bpp ${bpp}`, setU16(seed, 28, bpp)]);
		for (const c of [1, 2, 3, 4, 5, 6, 0xffff]) cases.push([`bmp compression ${c}`, setU32(seed, 30, c, true)]);
	}
	if (name === "png") {
		for (const v of big) {
			cases.push([`png width ${v}`, setU32(seed, 16, v, false)]);
			cases.push([`png height ${v}`, setU32(seed, 20, v, false)]);
		}
		cases.push(["png 30000x30000", setU32(setU32(seed, 16, 30000, false), 20, 30000, false)]);
	}
	if (name === "tiff") {
		// The first IFD offset and the entry count of that IFD.
		for (const v of big) cases.push([`tiff ifd offset ${v}`, setU32(seed, 4, v, true)]);
	}
	return cases;
}

// Runs one case in the page; resolves to a short outcome string.
function runCase(page, kind, name, bytes) {
	const work = page.evaluate(async ({ kind, name, bytes, timeout }) => {
		const data = new Uint8Array(bytes);
		const finish = (fn) => new Promise((resolve) => {
			const timer = setTimeout(() => resolve("NO CALLBACK"), timeout);
			// A decoder error that escapes as an unhandled rejection never
			// reaches the callback; report it at once instead of waiting.
			const onRejection = (event) => {
				clearTimeout(timer);
				resolve(`UNHANDLED: ${event.reason?.message ?? event.reason}`);
			};
			window.addEventListener("unhandledrejection", onRejection, { once: true });
			const done = (outcome) => {
				clearTimeout(timer);
				window.removeEventListener("unhandledrejection", onRejection);
				resolve(outcome);
			};
			try {
				fn(done);
			} catch (error) {
				done(`throw: ${error?.message}`);
			}
		});
		if (kind === "image") {
			const { read_image_file } = await import("/src/functions.js");
			return finish((done) => read_image_file(new Blob([data]), (error, info) => {
				if (error) return done("error");
				const d = info.image || info.image_data; // D-034: an ImageBitmap for most PNGs
				done(d ? `image ${d.width}x${d.height}` : `image (${info.file_format})`);
			}));
		}
		const ext = name.split(".").pop();
		const file = new File([data], `fuzz.${ext}`);
		// A page reopened after a crash has not loaded it yet (D-033).
		await (await import("/src/helpers.js")).load_script("lib/anypalette-0.6.0.js");
		return finish((done) => AnyPalette.loadPalette({ file }, (error, palette) => {
			done(error ? "error" : `palette ${palette.length}`);
		}));
	}, { kind, name, bytes, timeout: CASE_TIMEOUT - 1000 });
	const hang = new Promise((resolve) => setTimeout(() => resolve("HANG"), CASE_TIMEOUT));
	return Promise.race([work, hang]);
}

const SEEDS = ["png", "jpeg", "webp", "bmp24", "bmp8", "bmp4", "bmp1", "tiff", "paint", "gpl", "jasc.pal", "riff.pal"];

test.skip(!process.env.FUZZ, "opt-in: set FUZZ=1");

for (const name of SEEDS) {
	test(`malformed ${name} files never hang, crash or throw uncaught`, async ({ page: firstPage, context, guard }) => {
		let page = firstPage;
		test.setTimeout(10 * 60_000);
		// Decoders may log their own errors; outcomes are judged below.
		guard.allowErrors.push(/./);
		let crashed = false;
		const uncaught = [];
		const dialogs = [];
		const watch = (p) => {
			p.on("pageerror", (error) => uncaught.push(error.message));
			p.on("crash", () => { crashed = true; });
			// A native alert() blocks the page; note it and dismiss it.
			p.on("dialog", (dialog) => {
				dialogs.push(dialog.message().split("\n")[0]);
				dialog.dismiss().catch(() => { });
			});
		};
		watch(page);
		await openApp(page);
		const seeds = await makeSeeds(page);
		seeds.paint = [...readFileSync(new URL("./files/paint-three-layers.paint", import.meta.url))];
		if (process.env.FUZZ_DUMP) (await import("node:fs")).writeFileSync(process.env.FUZZ_DUMP, JSON.stringify(seeds));
		const seed = seeds[name];
		const random = mulberry32([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0x15A1));
		// A palette file is also tried as an image (open_from_file does both).
		const kinds = /pal|gpl/.test(name) ? ["image", "palette"] : ["image"];
		const bad = [];
		const tally = {};
		for (const [label, bytes] of [["valid", seed], ...mutations(name, seed, random)]) {
			for (const kind of kinds) {
				if (process.env.FUZZ_ONLY && !`${name} ${label}`.includes(process.env.FUZZ_ONLY)) continue;
				const before = uncaught.length;
				const dialogsBefore = dialogs.length;
				const outcome = crashed ? "CRASH" : await runCase(page, kind, name, bytes);
				const extra = [...uncaught.slice(before).map((m) => `uncaught: ${m}`), ...dialogs.slice(dialogsBefore).map((m) => `alert: ${m}`)];
				if (process.env.FUZZ_VERBOSE) console.log(`${name} [${label}] as ${kind}: ${outcome} ${extra.join(" | ")}`);
				const key = `${kind}: ${outcome.replace(/\d+x\d+/, "WxH").replace(/palette \d+/, "palette N")}`;
				tally[key] = (tally[key] || 0) + 1;
				if (/HANG|CRASH|NO CALLBACK|UNHANDLED/.test(outcome) || extra.length) {
					bad.push(`[${label}] as ${kind}: ${outcome}${extra.length ? ` + ${extra.join(" | ")}` : ""}`);
				}
				if (outcome === "HANG" && process.env.FUZZ_DUMP_HANGS) {
					const fs = await import("node:fs");
					fs.writeFileSync(`${process.env.FUZZ_DUMP_HANGS}/${name}-${label.replace(/\W+/g, "_")}.bin`, Buffer.from(bytes));
				}
				if (outcome === "HANG" || crashed) {
					// WHY a new page: a page stuck in a busy loop cannot navigate.
					crashed = false;
					page.close({ runBeforeUnload: false }).catch(() => { });
					page = await context.newPage();
					watch(page);
					await openApp(page);
				} else {
					// Close error windows, so the cases do not pile them up.
					await page.evaluate(() => document.querySelectorAll(".window:not(.tool-window)").forEach((w) => {
						if (w.id !== "about-paint" && getComputedStyle(w).display !== "none") w.$window?.close(true);
					}));
				}
			}
		}
		console.log(`${name} outcomes:\n${Object.entries(tally).map(([k, n]) => `  ${n}\t${k}`).join("\n")}`);
		expect(bad, `malformed ${name} files that hang, crash or throw uncaught`).toEqual([]);
	});
}
