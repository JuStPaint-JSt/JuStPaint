// Dev-only (D-048, D-051): every different frame painted during a start, as PNG
// files, on a slowed down CPU with nothing cached: shows flashes of unstyled
// or half-built interface.
//   node scripts/bench/film-start.mjs old=/tmp/v170/app new=app --theme=classic.css --out=captures/film
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "", slowdown: 4, out: "captures/film" });
await serve(variants);
const browser = await launch({ gpu: false });
for (const { name, url } of variants) {
	const { context, page } = await open_app(browser, url, { theme: options.theme, viewport: { width: 900, height: 600 }, go: false });
	const cdp = await context.newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown });
	const frames = [];
	cdp.on("Page.screencastFrame", ({ metadata, data, sessionId }) => {
		frames.push([metadata.timestamp, Buffer.from(data, "base64")]);
		cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => { });
	});
	await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
	const start = Date.now() / 1000;
	await page.goto(url);
	await page.waitForTimeout(2500);
	const folder = `${options.out}/${name}${options.theme ? `-${options.theme.replace(".css", "")}` : ""}`;
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder, { recursive: true });
	const kept = [];
	let last;
	for (const [time, png] of frames) {
		if (!last || !png.equals(last)) {
			const ms = Math.max(0, Math.round((time - start) * 1000));
			writeFileSync(`${folder}/${String(kept.length).padStart(2, "0")}-${ms}ms.png`, png);
			kept.push(ms);
		}
		last = png;
	}
	console.log(`${name}: ${kept.length} different frames, at ${kept.join(", ")} ms -> ${folder}/`);
	await context.close();
}
await browser.close();
process.exit(0);
