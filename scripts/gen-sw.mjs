// Dev-only: writes the precache list and cache version into app/sw.js (D-027).
//   node scripts/gen-sw.mjs          rewrite the generated block of app/sw.js
//   node scripts/gen-sw.mjs --check  exit 1 if app/sw.js is stale
// Run it after every change in app/ (`npm run sw`); tests run --check.
// VERSION = hash of every app file (path + content) and of sw.js outside the
// generated block, so any change gives a new cache and a new sw.js, which is
// what makes the browser install the update. Every file carries its own hash
// too: the browser checks it while installing (D-049).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../app/", import.meta.url));
/**
 * Only for the browser's install window, so for whoever has not installed the app yet: an
 * installed copy would store it for nothing.
 */
const NOT_STORED = ["images/meta/main-screenshot.webp"];
const BLOCK = /(\/\/ BEGIN GENERATED[^\n]*\n)[\s\S]*?(\/\/ END GENERATED\n)/;

function listFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = join(dir, entry.name);
		return entry.isDirectory() ? listFiles(full) : [full];
	});
}

/** `app` = the app folder; tests pass a temporary copy. */
export function generate(app = APP) {
	const SW = join(app, "sw.js");
	const current = readFileSync(SW, "utf8");
	if (!BLOCK.test(current)) throw new Error("app/sw.js: generated block markers not found");

	const files = listFiles(app)
		.filter((full) => full !== SW)
		.map((full) => relative(app, full).split(sep).join("/"))
		.filter((path) => !NOT_STORED.includes(path))
		.sort();

	const hash = createHash("sha256");
	hash.update(current.replace(BLOCK, "$1$2"));
	for (const path of files) {
		hash.update(`\0${path}\0`);
		hash.update(readFileSync(join(app, path)));
	}
	const version = hash.digest("hex").slice(0, 16);

	const body = [
		`const VERSION = "${version}";`,
		"const PRECACHE = {",
		...files.map((path) => {
			const digest = createHash("sha256").update(readFileSync(join(app, path))).digest("base64");
			return `\t${JSON.stringify(encodeURI(path))}: "sha256-${digest}",`;
		}),
		"};",
		"",
	].join("\n");
	const next = current.replace(BLOCK, (_, begin, end) => begin + body + end);
	return { current, next, version, count: files.length, write: () => writeFileSync(SW, next) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { current, next, version, count, write } = generate();
	if (process.argv.includes("--check")) {
		if (current !== next) {
			console.error("app/sw.js is stale: run `npm run sw`");
			process.exit(1);
		}
		console.log(`app/sw.js is current (${count} files, version ${version})`);
	} else {
		if (current !== next) write();
		console.log(`app/sw.js: ${count} files, version ${version}${current === next ? " (unchanged)" : ""}`);
	}
}
