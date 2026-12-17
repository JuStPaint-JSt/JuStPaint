// Dev-only: draws the Just UI's canvas cursors (D-037), in the style of
// Windows 11 Paint's (VM photos captures/reference/just/cursor-*.jpg,
// brush-100px.jpg, cursor-line.jpg). Nothing of Microsoft's: the tool
// cursors are Fluent UI System Icons (MIT, the toolbar's icon set), the
// crosshairs are drawn here.
//   node scripts/gen-just-cursors.mjs   (or `npm run cursors`), then `npm run sw`
// Writes app/images/just/cursors/<name>.png (1x) and <name>@2x.png, used in
// app/styles/themes/just.css with image-set(). Hotspots: HOTSPOTS below
// (1x pixels), to be copied into the CSS.
// WHY screenshots of an SVG in Brave: the PNGs come out the same as the
// browser draws the icons, with no image tool to install; a screenshot is
// not subject to Brave's canvas farbling.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const SRC = fileURLToPath(new URL("../node_modules/@fluentui/svg-icons/icons/", import.meta.url));
const OUT = fileURLToPath(new URL("../app/images/just/cursors/", import.meta.url));

/** @param {string} name Fluent file name without .svg */
const fluent = (name) => {
	const svg = readFileSync(`${SRC}${name}.svg`, "utf8");
	return [...svg.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]).join(" ");
};

/**
 * A Fluent icon (20 px) as a cursor of 24 px: black outline, white inside
 * (the filled variant) and a white halo, so it shows on any color.
 * @param {string} outline regular icon
 * @param {string} silhouette filled icon
 * @param {string} [transform] in icon units
 * @param {string} [extra] more white shapes under the outline (the filled
 *   icons leave some parts hollow)
 * @param {boolean} [solid] without the outline's holes (its first subpath
 *   only): a solid black icon
 */
const icon_cursor = (outline, silhouette, transform = "", extra = "", solid = false) => `
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
	<g transform="translate(2 2) ${transform}">
		<g fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round">
			<path d="${fluent(silhouette)}"/>${extra}
		</g>
		<path fill="#000" d="${solid ? fluent(outline).split(/(?=M)/)[0] : fluent(outline)}"/>
	</g>
</svg>`;

/**
 * Selections and shapes: a thin crosshair with a small hollow circle in the
 * middle (cursor-line.jpg: about 21 px across, the circle about 5 px). A
 * white edge keeps it visible on black.
 */
const PRECISE = `
<svg xmlns="http://www.w3.org/2000/svg" width="23" height="23" viewBox="0 0 23 23" shape-rendering="crispEdges">
	<g fill="#fff">
		<rect x="10" y="0" width="3" height="10"/><rect x="10" y="13" width="3" height="10"/>
		<rect x="0" y="10" width="10" height="3"/><rect x="13" y="10" width="10" height="3"/>
	</g>
	<g fill="#000">
		<rect x="11" y="1" width="1" height="8"/><rect x="11" y="14" width="1" height="8"/>
		<rect x="1" y="11" width="8" height="1"/><rect x="14" y="11" width="8" height="1"/>
	</g>
	<circle cx="11.5" cy="11.5" r="2.5" fill="#fff" stroke="#000" stroke-width="1" shape-rendering="auto"/>
</svg>`;

/**
 * Brushes and the eraser: a small dotted crosshair (brush-100px.jpg: about
 * 19 px across), over the stamp preview the engine draws in the tool's
 * color. Black and white dots, visible on any color.
 */
const DOTTED = (() => {
	const dots = [];
	const dot = (x, y, color) => dots.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${color}"/>`);
	const c = 9;
	dot(c, c, "#fff");
	for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
		dot(c + dx, c + dy, "#000");
		for (let d = 6; d <= 9; d++) {
			dot(c + dx * d, c + dy * d, d % 2 ? "#fff" : "#000");
		}
	}
	return `
<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 19 19" shape-rendering="crispEdges">
	${dots.join("\n\t")}
</svg>`;
})();

const CURSORS = {
	// Tip at the bottom left, as in Windows 11.
	pencil: icon_cursor("edit_20_regular", "edit_20_filled"),
	// Mirrored: the paint drop at the bottom left, as the VM's bucket.
	fill: icon_cursor("paint_bucket_20_regular", "paint_bucket_20_filled", "translate(20 0) scale(-1 1)",
		`<polygon points="8.5,4.2 2.2,10.5 7.76,16 14.1,9.75" stroke="none"/><circle cx="15.5" cy="14.9" r="1.6" stroke="none"/>`),
	// Solid black in Windows 11: the filled icon over its white halo.
	"pick-color": icon_cursor("eyedropper_20_filled", "eyedropper_20_filled", "", "", true),
	// A plain magnifier, the lens white inside.
	magnifier: icon_cursor("search_20_regular", "search_20_filled", "", `<circle cx="9.5" cy="9.5" r="5.5" stroke="none"/>`),
	precise: PRECISE,
	dotted: DOTTED,
};

/** Hotspots in 1x pixels (copy into just.css). */
const HOTSPOTS = {
	pencil: [4, 20],
	fill: [6, 19],
	"pick-color": [4, 20],
	magnifier: [11, 11],
	precise: [11, 11],
	dotted: [9, 9],
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/brave-origin" });
for (const scale of [1, 2]) {
	const page = await browser.newPage({ deviceScaleFactor: scale });
	for (const [name, svg] of Object.entries(CURSORS)) {
		await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
		const png = await page.locator("svg").screenshot({ omitBackground: true });
		const file = `${OUT}${name}${scale === 2 ? "@2x" : ""}.png`;
		writeFileSync(file, png);
		console.log(file.slice(file.indexOf("app/")), png.length, "B", scale === 1 ? `hotspot ${HOTSPOTS[name].join(" ")}` : "");
	}
	await page.close();
}
await browser.close();
