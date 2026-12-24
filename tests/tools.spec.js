// The drawing tools and image commands in the engine, the same in both interfaces: what they
// leave behind.
import { test, expect } from "./fixtures.js";
import { dragOnCanvas, openApp, selectTool } from "./helpers.js";

test("selections, text boxes and picks of a tool leave nothing listening", async ({ page }) => {
	await openApp(page);
	const listeners = () => page.evaluate(() => Object.values($._data(window, "events")).reduce((sum, { length }) => sum + length, 0));
	const use = async (times) => {
		for (let i = 0; i < times; i++) {
			for (const tool of ["Select", "Free-Form Select", "Text"]) {
				await selectTool(page, tool);
				await dragOnCanvas(page, [0.1, 0.1], [0.4, 0.4]);
			}
			await selectTool(page, "Brush");
			await selectTool(page, "Rectangle");
		}
	};
	await use(1);
	const after_one = await listeners();
	await use(4);
	expect(await listeners()).toBe(after_one);
});
