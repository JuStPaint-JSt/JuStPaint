// Dev-only: the picture at the top of a GitHub release (docs/RELEASE.md): a
// picture open in the app and About, which shows the version, next to it. Once
// for GitHub's light theme, once for its dark one. From 2.0.0 on in Just (owner,
// 2026-12-24), with the About window of the Windows 98 interface, which gets
// Just's look too: Just itself has About in its Settings.
//   node scripts/release-shot.mjs <app folder> <picture> <output folder> [light theme] [dark theme]
// The dark one is also the picture the browser shows when it offers to install the app
// (the manifest's, D-069 Am. 1): with "install" as the output folder only that is written,
// to app/images/meta/ (then `npm run sw`).
// An older version: git archive v1.7.0 app | tar x -C /tmp/v170
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { launch, open_app, serve } from "./bench/common.mjs";

const [dir, picture, out, light = "just-light.css", dark = "just-dark.css"] = process.argv.slice(2);
const SIZE = { width: 1440, height: 810 };
/** Room for the shadow around the window. */
const MARGIN = 24;

const variants = [{ name: "app", dir }];
await serve(variants, 8870);
const install = out === "install";
/** Of what the browser shows about 290 px wide: small, but sharp at a scale of 2. */
const INSTALL_PICTURE = "app/images/meta/main-screenshot.webp";
if (!install) {
	mkdirSync(out, { recursive: true });
}
const browser = await launch({ gpu: false });
for (const [name, theme] of install ? [["dark", dark]] : [["light", light], ["dark", dark]]) {
	const { context, page } = await open_app(browser, variants[0].url, { theme, viewport: SIZE, scale: install ? 1 : 2 });
	const version = await page.evaluate(async (data) => {
		const app = await import("./src/functions.js");
		const blob = await (await fetch(data)).blob();
		app.open_from_file(new File([blob], "JuStPaint.png", { type: "image/png" }));
		return document.querySelector("#jspaint-version").textContent.replace("Version ", "");
	}, `data:image/png;base64,${readFileSync(picture, "base64")}`);
	await page.waitForTimeout(1000);
	await page.evaluate(async (in_just) => {
		const { set_magnification, show_about_paint } = await import("./src/functions.js");
		if (in_just) {
			set_magnification(0.8); // (it has the picture in the middle: room for About beside it)
		}
		show_about_paint();
		const about = document.querySelector(".window.about-paint, .about-paint");
		// Beside the picture, as if dragged there.
		about.style.left = `${innerWidth - about.offsetWidth - 40}px`;
		about.style.top = `${Math.round((innerHeight - about.offsetHeight) / 2)}px`;
	}, theme.startsWith("just"));
	await page.waitForTimeout(500);
	if (install) {
		// (The window alone: the browser puts it in a frame of its own.)
		const cdp = await context.newCDPSession(page);
		const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: 85 });
		writeFileSync(INSTALL_PICTURE, Buffer.from(data, "base64"));
		console.log(INSTALL_PICTURE, statSync(INSTALL_PICTURE).size);
		break;
	}
	const shot = (await page.screenshot({ type: "png" })).toString("base64");
	// Round corners and a shadow on a transparent ground, as a window has.
	const frame = await context.newPage();
	await frame.setViewportSize({ width: SIZE.width + 2 * MARGIN, height: SIZE.height + 2 * MARGIN });
	await frame.setContent(`<body style="margin: ${MARGIN}px"><img src="data:image/png;base64,${shot}" style="display: block; width: ${SIZE.width}px; border-radius: 10px; box-shadow: 0 0 0 1px rgb(128 128 128 / 0.35), 0 6px 18px rgb(0 0 0 / 0.28)">`);
	await frame.locator("img").evaluate((img) => img.decode());
	const cdp = await context.newCDPSession(frame);
	await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
	const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: 90 });
	const file = `${out}/JuStPaint-${version}-${name}.webp`;
	writeFileSync(file, Buffer.from(data, "base64"));
	console.log(file, statSync(file).size);
	await context.close();
}
await browser.close();
process.exit(0);
