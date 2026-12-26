/* global main_canvas, main_ctx */
// Dev-only: File > Save as PNG of a 3000x2000 photo (scripts/make-test-image.mjs): how long until the file
// is there, and the longest time the app stands still meanwhile (docs/MEASURE.md 3.12).
//   node scripts/bench/save-png.mjs old=/tmp/v200/app new=app --photo=test-3000x2000.png --cpu=4
import { readFileSync } from "node:fs";
import { launch, median, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ cpu: 1, port: 8891, photo: "test-3000x2000.png", runs: 3 });
await serve(variants, options.port);
const photo = readFileSync(options.photo).toString("base64");
for (const { name, url } of variants) {
	const browser = await launch();
	const { page, context } = await open_app(browser, url, { theme: "just-light.css" });
	await page.evaluate(async (photo) => {
		const image = new Image();
		image.src = `data:image/png;base64,${photo}`;
		await image.decode();
		(await import("/src/functions.js")).resize_canvas_and_save_dimensions(image.width, image.height);
		main_ctx.drawImage(image, 0, 0);
	}, photo);
	const cdp = await context.newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
	const runs = [];
	for (let i = 0; i < options.runs; i++) {
		runs.push(await page.evaluate(async () => {
			const { get_image_blob } = await import("/src/functions.js");
			let last = performance.now();
			let still = 0;
			let go = true;
			const tick = () => {
				still = Math.max(still, performance.now() - last);
				last = performance.now();
				if (go) {
					setTimeout(tick);
				}
			};
			tick();
			const start = performance.now();
			const blob = await get_image_blob(main_canvas, "image/png");
			const total = performance.now() - start;
			await new Promise((done) => { setTimeout(done, 100); });
			go = false;
			return { total, still, bytes: blob.size };
		}));
	}
	console.log(`${name}: until the file is there ${median(runs.map((r) => r.total)).toFixed(0)} ms, standing still ${median(runs.map((r) => r.still)).toFixed(0)} ms, ${runs[0].bytes} bytes (processor ${options.cpu}x slower)`);
	await browser.close();
}
process.exit(0);
