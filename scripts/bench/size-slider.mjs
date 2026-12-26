/* global stroke_size:writable */
/* exported stroke_size */
// Dev-only: the Size slider dragged with the mouse while a shape is open, from 160 to 248 px and back: frames.
//   node scripts/bench/size-slider.mjs old=/tmp/v200/app new=app --cpu=4 --size=3000x2000
// (`--cpu=4`: a processor four times slower. The textures: v2.1 and later.)
import { launch, open_app, read_args, serve } from "./common.mjs";
const { variants, options } = read_args({ cpu: 1, port: 8893, shapes: "Oval,Heart", textures: "|crayon|oil", size: "", rounds: 2 });
await serve(variants, options.port);
const browser = await launch({ gpu: true });
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const all = {};
for (let round = 0; round < options.rounds; round++) {
	for (const { name, url } of variants) {
		const { page, context } = await open_app(browser, url, { theme: "just-light.css", viewport: { width: 1600, height: 900 } });
		await page.evaluate(async (big) => {
			const f = await import("/src/functions.js");
			await (await import("/src/just/just-shapes.js")).load_shape_textures?.();
			if (big) { const [w, h] = big.split("x").map(Number); f.resize_canvas_and_save_dimensions(w, h); }
		}, options.size);
		const cdp = await context.newCDPSession(page);
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.cpu });
		for (const texture of options.textures.split("|")) {
			for (const shape of options.shapes.split(",")) {
				await page.evaluate(async ([shape, texture]) => {
					(await import("/src/just/just-ribbon.js")).shape_textures.stroke = texture;
					document.querySelector(`.just-shape[data-tooltip="${shape}"]`).click();
					stroke_size = 100; $(window).triggerHandler("option-changed");
				}, [shape, texture]);
				const c = await page.locator(".main-canvas").boundingBox();
				await page.mouse.move(c.x + c.width * 0.25, c.y + c.height * 0.25);
				await page.mouse.down(); await page.mouse.move(c.x + c.width * 0.8, c.y + c.height * 0.8, { steps: 3 }); await page.mouse.up();
				await page.waitForTimeout(400);
				const s = await page.locator(".just-side .just-slider").first().boundingBox();
				const x = s.x + s.width / 2;
				const at = await page.evaluate(() => { const i = document.querySelector(".just-side .just-slider"); return i.value / i.max; });
				await page.mouse.move(x, s.y + 8 + (s.height - 16) * (1 - at));
				await page.mouse.down();
				await page.evaluate(() => {
					window.stamps = [];
					window.go = true;
					const tick = (time) => {
						window.stamps.push(time);
						if (window.go) {
							requestAnimationFrame(tick);
						}
					};
					requestAnimationFrame(tick);
				});
				for (let i = 0; i < 90; i++) {
					const part = 0.86 + 0.13 * Math.sin(i / 9);
					page.mouse.move(x, s.y + 8 + (s.height - 16) * (1 - part)).catch(() => { });
					await new Promise((done) => { setTimeout(done, 16); });
				}
				const stamps = await page.evaluate(() => { window.go = false; return window.stamps; });
				await page.mouse.up();
				const size = await page.evaluate(() => stroke_size);
				const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
				const key = `${(texture || "solid").padEnd(7)} ${shape}`;
				((all[key] ??= {})[name] ??= []).push({ fps: 1000 * gaps.length / (stamps.at(-1) - stamps[0]), worst: Math.max(...gaps), slow: gaps.filter((g) => g > 34).length, size });
				await page.waitForTimeout(200);
				await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
			}
		}
		await context.close();
	}
}
console.log(`cpu ${options.cpu}x, picture ${options.size || "683x384"}: frames per second / slowest frame ms / frames over 34 ms`);
for (const [key, by] of Object.entries(all)) {
	console.log(key.padEnd(16), Object.entries(by).map(([name, r]) => `${name}: ${mid(r.map((x) => x.fps)).toFixed(0)} / ${mid(r.map((x) => x.worst)).toFixed(0)} / ${mid(r.map((x) => x.slow))} (at ${r[0].size})`).join("    "));
}
await browser.close(); process.exit(0);
