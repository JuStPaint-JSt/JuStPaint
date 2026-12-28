// Dev-only: makes the libraries in app/lib/ from their readable sources in
// vendor/ (D-050): smaller files, the same code.
//   node scripts/build-libs.mjs          write app/lib/ (`npm run libs`), then `npm run sw`
//   node scripts/build-libs.mjs --check  exit 1 if app/lib/ is not what vendor/ gives
// WHY not a build step of the app (D-004): it runs once per change of a
// library; app/ is still served as it lies in the repository. Edit a library
// in vendor/, never in app/lib/. (jQuery, pako and libtess come minified from
// their authors and are not made here.)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";

const VENDOR = fileURLToPath(new URL("../vendor/", import.meta.url));
const LIB = fileURLToPath(new URL("../app/lib/", import.meta.url));

/** vendor/ file -> app/lib/ file */
const FILES = {
	"anypalette-0.6.0.js": "anypalette-0.6.0.js",
	"bmp.js": "bmp.js",
	"FileSaver.js": "FileSaver.js",
	"font-detective.js": "font-detective.js",
	"UPNG.js": "UPNG.js",
	"UTIF.js": "UTIF.js",
	"os-gui/$Window.js": "os-gui/$Window.js",
	"os-gui/MenuBar.js": "os-gui/MenuBar.js",
	"os-gui/parse-theme.js": "os-gui/parse-theme.js",
	"os-gui/layout.css": "os-gui/build/layout.css",
	"os-gui/windows-98.css": "os-gui/build/windows-98.css",
	"98.css/98.custom-build.css": "98.css/98.custom-build.css",
};

/**
 * AnyPalette's Browserify bundle without the modules no palette format of
 * ours reaches in a browser: 192 KB of Node.js polyfills (buffer, stream,
 * events, process...) and an XML to JSON converter.
 * @param {string} source
 */
function strip_anypalette(source) {
	const UNUSED = new Set([1, 2, 3, 5, 6, 8, 9, ...Array.from({ length: 18 }, (_, i) => 11 + i), 32, 35]);
	/** Their packages, named in the header of the bundle (and no longer in THIRD-PARTY-NOTICES.txt). */
	const PACKAGES = ["base64-js", "browser-resolve", "buffer", "events", "ieee754", "inherits", "process", "readable-stream", "safe-buffer", "stream-browserify", "string_decoder", "util-deprecate"];
	/** What is left of those that others still `require`. */
	const STUBS = { 3: "exports.Buffer=undefined;", 32: "", 35: "" };
	const HEAD = ":[function(require,module,exports){\n";
	const start = source.indexOf(`1${HEAD}`);
	const between = [...source.matchAll(/\n\},(\{[^\n]*?\})\],(\d+):\[function\(require,module,exports\)\{\n/g)];
	const modules = [{ id: 1, from: start + `1${HEAD}`.length }, ...between.map((m) => ({ id: Number(m[2]), from: m.index + m[0].length }))];
	if (start < 0 || modules.length !== 57) {
		throw new Error(`anypalette: not the bundle this script knows (${modules.length} modules)`);
	}
	const top = PACKAGES.reduce((header, name) => header.replace(new RegExp(`^ \\* ${name}:\\n(?: \\*   .*\\n)+ \\*\\n`, "m"), ""), source.slice(0, start));
	return top + modules.flatMap(({ id, from }, i) => {
		const end = between[i];
		if (UNUSED.has(id)) {
			return id in STUBS ? [`${id}${HEAD}${STUBS[id]}\n},{}]`] : [];
		}
		return [`${id}${HEAD}${end ? `${source.slice(from, end.index)}\n},${end[1]}]` : source.slice(from)}`];
	}).join(",");
}

/** An SVG in a data: URL without its indentation, and only what has to be written as %xx. */
const tighten_svg = (/** @type {string} */ svg) => decodeURIComponent(svg).trim()
	.replace(/>\s+</g, "><").replace(/\s+/g, " ").replaceAll('"', "'")
	.replace(/[%#<>]/g, encodeURIComponent);

/** @returns {Record<string, string>} app/lib/ path -> content */
export function build() {
	return Object.fromEntries(Object.entries(FILES).map(([from, to]) => {
		let source = readFileSync(VENDOR + from, "utf8");
		if (from.startsWith("anypalette")) {
			source = strip_anypalette(source);
		}
		const css = from.endsWith(".css");
		if (css) {
			source = source.replace(/^\s*-o-border-image:[^;]*;$/gm, ""); // (Opera 12)
			source = source.replace(/url\("data:image\/svg\+xml,([^"]*)"\)/g, (_all, svg) => `url("data:image/svg+xml,${tighten_svg(svg)}")`);
		}
		// (CSS: whitespace only, so that the rules stay the same one by one.)
		const { code, warnings } = transformSync(source, { ...(css ? { minifyWhitespace: true, loader: "css" } : { minify: true, loader: "js" }), legalComments: "inline" });
		for (const { text } of warnings) {
			console.warn(`${from}: ${text}`);
		}
		return [to, `/* From vendor/${from} (scripts/build-libs.mjs); license: THIRD-PARTY-NOTICES.txt */\n${code}`];
	}));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const check = process.argv.includes("--check");
	let stale = 0;
	let before = 0;
	let after = 0;
	for (const [to, content] of Object.entries(build())) {
		const current = readFileSync(LIB + to, "utf8");
		before += Buffer.byteLength(current);
		after += Buffer.byteLength(content);
		if (current !== content) {
			stale++;
			console.log(`${check ? "stale" : "written"}: app/lib/${to} (${Buffer.byteLength(content)} B)`);
			if (!check) {
				writeFileSync(LIB + to, content);
			}
		}
	}
	console.log(check ? `app/lib/: ${stale} stale` : `app/lib/: ${before} -> ${after} B`);
	process.exit(check && stale ? 1 : 0);
}
