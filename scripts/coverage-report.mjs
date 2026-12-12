// Dev-only: merge the V8 coverage written by `COVERAGE=1 npm test`
// (tests/fixtures.js) and list the functions of app/src that no test ran.
// Usage: node scripts/coverage-report.mjs [captures/coverage] [--blocks]
// The list is only a set of candidates: every entry must be traced by hand
// before anything is removed (D-012) - a test suite never covers all
// legitimate paths (errors, rare files, other browsers).
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const showBlocks = args.includes("--blocks");
const dir = args.find((a) => !a.startsWith("--")) || "captures/coverage";

/** url -> { source, covered: Uint8Array, functions: Map<key, {name, start, end, ran}> } */
const files = new Map();

for (const name of fs.readdirSync(dir)) {
	if (!name.endsWith(".json")) continue;
	for (const entry of JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"))) {
		const url = new URL(entry.url).pathname;
		let file = files.get(url);
		if (!file) {
			file = { source: entry.source, covered: new Uint8Array(entry.source.length), functions: new Map() };
			files.set(url, file);
		}
		if (file.source !== entry.source) throw new Error(`source of ${url} differs between runs`);
		// V8 block ranges nest; the innermost range holds the count of its
		// characters, so apply outer ranges first and let inner ones override.
		const counts = new Int32Array(entry.source.length);
		const ranges = entry.functions.flatMap((f) => f.ranges)
			.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
		for (const r of ranges) counts.fill(r.count, r.startOffset, r.endOffset);
		for (let i = 0; i < counts.length; i++) if (counts[i] > 0) file.covered[i] = 1;
		for (const f of entry.functions) {
			const [whole] = f.ranges;
			const key = `${whole.startOffset}:${whole.endOffset}`;
			const known = file.functions.get(key) || { name: f.functionName, start: whole.startOffset, end: whole.endOffset, ran: false };
			if (whole.count > 0) known.ran = true;
			file.functions.set(key, known);
		}
	}
}

const lineOf = (source, offset) => source.slice(0, offset).split("\n").length;
let total = 0;
for (const [url, file] of [...files].sort()) {
	const dead = [...file.functions.values()]
		.filter((f) => !f.ran && f.end - f.start < file.source.length)
		// skip functions nested in another function that never ran
		.filter((f, _, all) => !all.some((o) => o !== f && o.start <= f.start && o.end >= f.end));
	const pct = (100 * file.covered.reduce((a, b) => a + b, 0) / file.source.length).toFixed(1);
	console.log(`\n${url}  (${pct} % of characters ran)`);
	for (const f of dead.sort((a, b) => a.start - b.start)) {
		total += f.end - f.start;
		console.log(`  ${String(lineOf(file.source, f.start)).padStart(5)}  ${f.name || "(anonymous)"}  ${f.end - f.start} B`);
	}
	if (showBlocks) {
		// uncovered stretches inside code that ran, 200+ characters
		for (let i = 0; i < file.covered.length;) {
			if (file.covered[i]) { i++; continue; }
			let j = i;
			while (j < file.covered.length && !file.covered[j]) j++;
			if (j - i >= 200 && !dead.some((f) => f.start <= i && f.end >= j)) {
				console.log(`  block ${lineOf(file.source, i)}-${lineOf(file.source, j)}  ${j - i} B`);
			}
			i = j;
		}
	}
}
console.log(`\nfunctions never run: ${total} B in total`);
