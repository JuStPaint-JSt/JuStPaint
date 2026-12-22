// Dev-only (D-051): what a start costs - time, JS heap, memory of every browser
// process, GPU buffers - for one or more app folders, interleaved.
//   node scripts/bench/start.mjs old=/tmp/v170/app new=app --theme=just-light.css --rounds=7
import { browser_memory, launch, open_app, read_args, serve, spread } from "./common.mjs";

const { variants, options } = read_args({ theme: "", rounds: 7 });
await serve(variants);
const results = variants.map(() => ({ start: [], heap: [], renderer: [], gpu_process: [], all: [], processes: [], gpu_buffers: [] }));
for (let round = 0; round < options.rounds; round++) {
	const order = [...variants.keys()];
	for (const i of round % 2 ? order.reverse() : order) {
		const browser = await launch();
		const { context, page, ready } = await open_app(browser, variants[i].url, { theme: options.theme, go: false });
		const before = performance.now();
		await ready();
		results[i].start.push(performance.now() - before);
		await page.waitForTimeout(2500);
		const cdp = await context.newCDPSession(page);
		await cdp.send("HeapProfiler.collectGarbage");
		await cdp.send("Performance.enable");
		const { metrics } = await cdp.send("Performance.getMetrics");
		results[i].heap.push(metrics.find(({ name }) => name === "JSHeapUsedSize").value / 2 ** 20);
		await page.waitForTimeout(400);
		for (const [key, value] of Object.entries(browser_memory())) {
			results[i][key].push(value);
		}
		await browser.close();
	}
}
console.log(`theme: ${options.theme || "default"}, ${options.rounds} rounds; median (min-max)`);
variants.forEach(({ name }, i) => {
	const { start, heap, renderer, gpu_process, all, processes, gpu_buffers } = results[i];
	console.log(`${name}: start ${spread(start)} ms | all processes ${spread(all)} MB in ${spread(processes)} | renderer ${spread(renderer)} MB | GPU process ${spread(gpu_process)} MB | GPU buffers ${spread(gpu_buffers)} MB | JS heap ${spread(heap, 1)} MB`);
});
process.exit(0);
