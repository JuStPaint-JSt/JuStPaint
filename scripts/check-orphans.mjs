// Dev-only: lists files in app/ that no other app file mentions (D-033).
//   node scripts/check-orphans.mjs   exit 1 if there is an unexpected orphan
// A file counts as referenced when its path relative to app/, or its bare
// name, appears in another text file of app/ (sw.js precache list excluded:
// it lists everything). A name used in several folders counts only with its
// folder ("dark/tools.svg"). Bare names keep it simple and err on the side
// of "referenced"; dynamically built paths go to ALLOWED with a reason.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("../app/", import.meta.url));
const TEXT = /\.(html?|js|mjs|css|json|webmanifest|txt|md|svg)$/i;
const BLOCK = /\/\/ BEGIN GENERATED[\s\S]*?\/\/ END GENERATED\n/;

/** Files reached without their name in the source, with the reason. */
const ALLOWED = {
	"index.html": "entry point",
	"sw.js": "registered by src/pwa.js (name is in the source, listed for clarity)",
	"CHANGELOG.md": "served for reading, linked from the docs",
	"GPL-3.0.txt": "license text shipped with the app (D-003)",
	"LICENSE.txt": "license text shipped with the app (D-003)",
	"THIRD-PARTY-NOTICES.txt": "license notices shipped with the app (D-003)",
};

/**
 * Paths built at run time from a quoted name: `prefix + name + suffix`.
 * Such a file counts as referenced when its name appears quoted in the app's
 * JS (e.g. "airbrush" for images/cursors/airbrush.png).
 */
const DYNAMIC = [
	{ prefix: "images/cursors/", suffix: ".png", by: "src/helpers.js make_css_cursor()" },
	{ prefix: "images/", suffix: "-32x32-8bpp.png", by: "src/msgbox.js iconID" },
	{ prefix: "images/transforms/", suffix: ".png", by: "src/functions.js Stretch/Skew dialog" },
	{ prefix: "help/p_rotate_", suffix: ".png", by: "src/image-manipulation.js rotate (cw/ccw)" },
];

function listFiles(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = join(dir, entry.name);
		return entry.isDirectory() ? listFiles(full) : [full];
	});
}

const files = listFiles(APP).map((full) => relative(APP, full).split(sep).join("/")).sort();
const texts = new Map(files.filter((f) => TEXT.test(f)).map((f) => {
	let text = readFileSync(join(APP, f), "utf8");
	if (f === "sw.js") text = text.replace(BLOCK, "");
	return [f, text];
}));

const js = [...texts].filter(([f]) => f.endsWith(".js")).map(([, text]) => text).join("\n");
const quoted = (name) => [`"${name}"`, `'${name}'`, `\`${name}\``, `"${name}" :`].some((q) => js.includes(q));
const news = texts.get("index.html");

const orphans = files.filter((file) => {
	if (ALLOWED[file]) return false;
	// The picture of a version in What's new (src/just/just-news.js).
	const version = file.match(/^images\/news\/([\d.]+)\.webp$/)?.[1];
	if (version && news.includes(`data-version="${version}"`)) return false;
	for (const { prefix, suffix } of DYNAMIC) {
		if (file.startsWith(prefix) && file.endsWith(suffix)) {
			const name = file.slice(prefix.length, -suffix.length);
			if (!name.includes("/") && quoted(name)) return false;
		}
	}
	const shared = files.filter((other) => basename(other) === basename(file)).length > 1;
	const name = shared ? file.split("/").slice(-2).join("/") : basename(file);
	const needles = [file, name, encodeURI(name)];
	for (const [other, text] of texts) {
		if (other !== file && needles.some((n) => text.includes(n))) return false;
	}
	return true;
});

for (const file of orphans) console.log(`orphan: app/${file}`);
console.log(`${files.length} files, ${orphans.length} orphan(s)`);
process.exit(orphans.length ? 1 : 0);
