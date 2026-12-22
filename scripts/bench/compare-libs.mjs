// Dev-only (D-050, D-051): app/lib/ against vendor/, in the browser: the same CSS
// rules one by one, and the same palettes from AnyPalette.js (every format
// written, read, and read damaged). Run after a change in build-libs.mjs.
//   node scripts/bench/compare-libs.mjs
import { readFileSync } from "node:fs";
import { launch } from "./common.mjs";

const browser = await launch({ gpu: false });
const page = await browser.newPage();
let problems = 0;
const rules = (file) => page.evaluate((css) => {
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(css);
	const walk = (list) => [...list].flatMap((rule) => (rule.cssRules && !rule.selectorText ?
		[rule.conditionText ?? rule.name ?? rule.constructor.name, ...walk(rule.cssRules)] : [rule.cssText]));
	return walk(sheet.cssRules).map((text) => text.replace(/\s+/g, "").replace(/url\("([^"]*)"\)/g, "url($1)").replace(/"/g, "'"));
}, readFileSync(file, "utf8"));
for (const [source, made] of [
	["vendor/os-gui/windows-98.css", "app/lib/os-gui/build/windows-98.css"],
	["vendor/os-gui/layout.css", "app/lib/os-gui/build/layout.css"],
	["vendor/98.css/98.custom-build.css", "app/lib/98.css/98.custom-build.css"],
]) {
	const [a, b] = [await rules(source), await rules(made)];
	const different = a.filter((rule, i) => rule !== b[i]).length + Math.abs(a.length - b.length);
	problems += different;
	console.log(`${made}: ${a.length} rules, ${different} different`);
}

/** Runs AnyPalette from `file` over all formats: [case, result] */
async function palettes(file) {
	const own_page = await browser.newPage();
	await own_page.addScriptTag({ content: readFileSync(file, "utf8") });
	return own_page.evaluate(async () => {
		const palette = new AnyPalette.Palette();
		for (const [red, green, blue] of [[1, 0, 0], [0, 0.5, 0], [0, 0, 0.98], [1, 1, 1], [0.03, 0.03, 0.03]]) {
			palette.push(new AnyPalette.Color({ red, green, blue }));
		}
		palette.name = "Test";
		palette.numberOfColumns = 3;
		let seed = 7;
		const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
		const load = (bytes, name) => new Promise((resolve) => {
			setTimeout(() => { resolve("no answer"); }, 4000);
			try {
				AnyPalette.loadPalette(new File([bytes], name), (error, loaded, format) => {
					// (A minified variable has another name in the browser's own messages.)
					resolve(error ? `error ${error.message.replace(/\S+(?= is not a function)/g, "...")}` : `${format?.name}: ${loaded.map(String).join()}`);
				});
			} catch (error) {
				resolve(`threw ${error.message}`);
			}
		});
		const cases = [];
		for (const [id, format] of Object.entries(AnyPalette.formats).filter(([, { write }]) => write)) {
			const bytes = new Uint8Array(await new Blob([AnyPalette.writePalette(palette, format)]).arrayBuffer());
			const name = `x.${format.fileExtensions[0]}`;
			cases.push([`${id} written`, bytes.join()], [`${id} read`, await load(bytes, name)]);
			for (let i = 0; i < 15; i++) {
				const damaged = bytes.slice(0, i % 3 ? bytes.length : Math.floor(random() * bytes.length));
				for (let k = 0; k < 3 && damaged.length; k++) {
					damaged[Math.floor(random() * damaged.length)] = Math.floor(random() * 256);
				}
				cases.push([`${id} damaged ${i}`, await load(damaged, name)]);
			}
		}
		return cases;
	});
}
const [a, b] = [await palettes("vendor/anypalette-0.6.0.js"), await palettes("app/lib/anypalette-0.6.0.js")];
for (const [name, result] of a.filter(([name, result], i) => b[i][1] !== result)) {
	console.log(`  ${name}\n    vendor: ${result.slice(0, 300)}\n    app:    ${b.find((entry) => entry[0] === name)[1].slice(0, 300)}`);
}
const different = a.filter(([name, result], i) => b[i]?.[0] !== name || b[i][1] !== result);
problems += different.length;
console.log(`AnyPalette.js: ${a.length} cases, ${different.length} different ${different.map(([name]) => name).join(", ")}`);
await browser.close();
process.exit(problems ? 1 : 0);
