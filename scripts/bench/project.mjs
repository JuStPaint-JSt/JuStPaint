/* global current_history_node, file_name, main_ctx, saved:writable */
// Dev-only: a big Paint project (D-098), saved and opened again: how long it takes, and how long the window stands still.
//   node scripts/bench/project.mjs new=app --width=4000 --height=3000 --layers=5
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ width: 4000, height: 3000, layers: 5, slowdown: 1 });
await serve(variants);
const browser = await launch();
for (const { name, url } of variants) {
	const { context, page } = await open_app(browser, url, { theme: "just-light.css" });
	const cdp = await context.newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown });
	const result = await page.evaluate(async ({ width, height, layers }) => {
		const f = await import("/src/functions.js");
		const { empty_picture } = await import("/src/picture-snapshots.js");
		f.resize_canvas_and_save_dimensions(width, height);
		// Something like a photo: gradients and grain, which do not pack well.
		const grain = new OffscreenCanvas(512, 512);
		const g = grain.getContext("2d");
		const data = g.createImageData(512, 512);
		data.data.forEach((_, i) => { data.data[i] = i % 4 === 3 ? 60 : Math.random() * 255; });
		g.putImageData(data, 0, 0);
		for (let i = 0; i < layers; i++) {
			if (i) {
				f.change_layers("New layer", ({ list, active, background }) => ({ background, active: active + 1, list: [...list, { hidden: false, picture: empty_picture(width, height) }] }));
			}
			f.undoable({ name: "Rectangle" }, () => {
				const gradient = main_ctx.createLinearGradient(0, 0, width, height);
				gradient.addColorStop(0, `hsl(${i * 70} 70% 60%)`);
				gradient.addColorStop(1, `hsl(${i * 70 + 120} 70% 40%)`);
				for (const style of [gradient, main_ctx.createPattern(grain, "repeat")]) {
					main_ctx.fillStyle = style;
					main_ctx.fillRect(i * 100, i * 100, width * 0.7, height * 0.7);
				}
			});
		}
		await new Promise((resolve) => { setTimeout(resolve, 4000); }); // (the autosave)
		let longest = 0, last = performance.now(), on = true;
		const tick = () => {
			const now = performance.now();
			longest = Math.max(longest, now - last);
			last = now;
			if (on) { setTimeout(tick, 0); }
		};
		const timed = async (work) => {
			longest = 0;
			last = performance.now();
			on = true;
			tick();
			const start = performance.now();
			const value = await work();
			const ms = performance.now() - start;
			on = false;
			return [value, `${Math.round(ms)} ms, the window stood still for ${Math.round(longest)} ms at most`];
		};
		let get_blob;
		const { showSaveFileDialog } = window.systemHooks;
		window.systemHooks.showSaveFileDialog = ({ getBlob }) => { get_blob = getBlob; return new Promise(() => { }); };
		f.file_save_as(undefined, undefined, "application/x-paint");
		const [file, saving] = await timed(() => get_blob("application/x-paint"));
		window.systemHooks.showSaveFileDialog = showSaveFileDialog;
		saved = true; // (or it asks before it opens another one)
		const [, opening] = await timed(() => new Promise((resolve) => {
			f.open_from_file(new File([file], "big.paint"));
			const look = () => { if (file_name === "big.paint" && current_history_node.layers) { resolve(); } else { setTimeout(look, 5); } };
			look();
		}));
		return `${width} x ${height}, ${layers} layers, ${(file.size / 1e6).toFixed(1)} MB: saved in ${saving}; opened in ${opening}`;
	}, options);
	console.log(`${name}: ${result}`);
	await context.close();
}
await browser.close();
process.exit(0);
