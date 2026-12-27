/* global main_canvas, main_ctx */
// Dev-only: does an animation of the Just UI begin and end where it should? Every part that comes
// or goes is held at both ends of its way and compared with the page at rest:
//   way in:  its last frame = open;  way out: its first frame = still open, its last = closed.
// What differs jumps on the screen (the layers went under the picture, the tour lost its layout).
//   node scripts/bench/animation-ends.mjs new=app --out=/tmp/ends --only=layers
import { writeFileSync } from "node:fs";
import { launch, open_app, read_args, serve } from "./common.mjs";

const { variants, options } = read_args({ theme: "just-dark.css", out: "", only: "", big: "" });
await serve(variants);
const press = (selector, nth = 0) => (page) => page.evaluate(([selector, nth]) => { /** @type {HTMLElement} */ (document.querySelectorAll(selector)[nth]).click(); }, [selector, nth]);
const key = (name) => (page) => page.keyboard.press(name);
const tool = (name) => press(`.just-group-tools .just-button[aria-label="${name}"]`);
const point = (x, y, button = "left") => async (page) => { await page.mouse.click(x, y, { button }); };
const menu = (nth, item) => async (page) => {
	await page.locator(".just-menu-row .menu-button").nth(nth).click();
	if (item) {
		await page.locator(".menu-popup:visible .menu-item", { hasText: item }).first().click();
	}
};
const hidden_layer = async (page) => {
	await page.evaluate(async () => { const { add_layer, toggle_layer } = await import("/src/just/just-layers.js"); add_layer?.(); toggle_layer?.(1); });
};
/** name: [open, close, before] @type {Record<string, [(page: any) => Promise<any>, (page: any) => Promise<any>, ((page: any) => Promise<any>)?]>} */
const parts = {
	"menu": [menu(0), key("Escape")],
	"menu, other place": [menu(1), point(640, 500)],
	"submenu": [async (page) => { await page.locator(".menu-popup:visible .menu-item[aria-haspopup=true]").last().hover(); await page.waitForTimeout(700); }, key("Escape"), menu(2)],
	"canvas menu": [point(500, 400, "right"), key("Escape"), press(".just-group-selection .just-button")],
	"list of brushes": [press(".just-split-more", 1), key("Escape")],
	"list of selections": [press(".just-split-more", 0), key("Escape")],
	"tooltip": [async (page) => { await page.locator('.just-group-tools .just-button[aria-label="Fill"]').hover(); await page.waitForTimeout(1200); }, (page) => page.mouse.move(640, 600)],
	"text bar": [tool("Text"), tool("Pencil")],
	"sliders": [tool("Pencil"), tool("Text"), tool("Text")],
	"sliders, fill": [tool("Fill"), tool("Pencil"), tool("Pencil")],
	"dialog": [key("Control+e"), key("Escape")],
	"message": [menu(0, "Manage"), key("Escape")],
	"edit colors": [press('.just-group-colors [data-tooltip^="Edit color"]'), key("Escape")],
	"history": [menu(1, "History"), press(".just-history .window-close-button, .window .window-close-button")],
	"thumbnail": [menu(2, "Thumbnail"), press(".thumbnail-window .window-close-button, .window .window-close-button")],
	"settings": [press('.just-menu-row [data-tooltip="Settings"]'), key("Escape")],
	"settings, theme": [press(".just-expander > summary"), press(".just-expander > summary"), press('.just-menu-row [data-tooltip="Settings"]')],
	"news": [press('.just-menu-row [data-tooltip^="What"]'), key("Escape")],
	"tour": [async (page) => { await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); }); }, key("Escape")],
	"tour, page 2": [press(".just-welcome-dots + *"), key("Escape"), async (page) => { await page.evaluate(async () => { (await import("/src/just/just-welcome.js")).show_welcome(); }); }],
	"layers": [press(".just-layers-button"), press(".just-layers-button"), async (page) => { for (let i = 0; i < 2; i++) { await press(".just-layers-button")(page); await page.waitForTimeout(500); } }],
	"hidden layer's bar": [key("Control+h"), key("Control+h"), hidden_layer],
	"toolbar folds": [(page) => page.setViewportSize({ width: 760, height: 850 }), (page) => page.setViewportSize({ width: 1280, height: 850 })],
};
const browser = await launch({ gpu: false });
const lab = await (await browser.newContext()).newPage();
/** How many pixels differ, and the box around them. */
const compare = (a, b) => lab.evaluate(async ([a, b]) => {
	const [one, two] = await Promise.all([a, b].map(async (data) => {
		const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
		const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
		ctx.drawImage(image, 0, 0);
		return ctx.getImageData(0, 0, image.width, image.height);
	}));
	let count = 0, x1 = Infinity, y1 = Infinity, x2 = -1, y2 = -1;
	for (let i = 0; i < one.data.length; i += 4) {
		if (Math.max(...[0, 1, 2].map((k) => Math.abs(one.data[i + k] - two.data[i + k]))) > 12) {
			const x = i / 4 % one.width, y = Math.floor(i / 4 / one.width);
			count++;
			x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
		}
	}
	return count ? `${count} px in ${x1},${y1} - ${x2},${y2}` : "same";
}, [a.toString("base64"), b.toString("base64")]);
const queue = variants.flatMap(({ name, url }) => Object.entries(parts).filter(([part]) => part.includes(options.only)).map(([part, steps]) => ({ name, url, part, steps })));
// (Several at once: nothing is timed here, the animations are held.)
await Promise.all(Array.from({ length: 6 }, async () => {
	for (let job = queue.shift(); job; job = queue.shift()) {
		const { name, url, part, steps: [open, close, before] } = job;
		const { context, page } = await open_app(browser, url, { theme: options.theme, animations: "on", viewport: { width: 1280, height: 850 } });
		page.on("pageerror", (error) => { console.log("  page error:", error.message); });
		const cdp = await context.newCDPSession(page);
		await cdp.send("Animation.enable");
		const rate = (playbackRate) => cdp.send("Animation.setPlaybackRate", { playbackRate });
		try {
			// A picture with something everywhere; bigger than the view with --big.
			await page.evaluate((big) => {
				if (big) {
					main_canvas.width = 2000;
					main_canvas.height = 1500;
				}
				for (let y = 0; y < main_canvas.height; y += 20) {
					for (let x = 0; x < main_canvas.width; x += 20) {
						main_ctx.fillStyle = `hsl(${(x * 7 + y * 3) % 360} 80% 60%)`;
						main_ctx.fillRect(x, y, 20, 20);
					}
				}
				window.dispatchEvent(new Event("resize"));
			}, options.big);
			await page.waitForTimeout(700);
			if (before) {
				await before(page);
				await page.waitForTimeout(700);
			}
			const shots = {};
			const shoot = async (as) => { shots[as] = await page.screenshot({ animations: "allow", caret: "hide" }); };
			/** @param {boolean} at_end or at the start */
			const hold = (at_end) => page.evaluate((at_end) => {
				const running = document.getAnimations().filter((animation) => animation.effect.getComputedTiming().iterations !== Infinity);
				for (const animation of running) {
					animation.pause();
					animation.currentTime = at_end ? Number(animation.effect.getComputedTiming().endTime) - 0.01 : 0;
				}
				window.held = running;
				return running.map((animation) => `${animation.effect.target.className?.baseVal ?? animation.effect.target.className}:${animation.transitionProperty ?? animation.animationName ?? "js"}`);
			}, at_end);
			const go_on = async () => {
				await rate(1);
				await page.evaluate(() => { window.held.forEach((animation) => { animation.finish(); }); });
				await page.waitForTimeout(900);
			};
			await shoot("closed");
			const moving = {};
			for (const [way, act] of [["in", open], ["out", close]]) {
				await rate(0);
				await act(page);
				await page.waitForTimeout(250);
				moving[way] = await hold(false);
				await shoot(`${way}-first`);
				await hold(true);
				await shoot(`${way}-last`);
				await go_on();
				await shoot(way === "in" ? "open" : "closed-again");
			}
			console.log(`${name} | ${part}\n    in:  first/closed ${await compare(shots["in-first"], shots.closed)} | last/open ${await compare(shots["in-last"], shots.open)}\n    out: first/open ${await compare(shots["out-first"], shots.open)} | last/closed ${await compare(shots["out-last"], shots["closed-again"])}`);
			if (options.why) {
				console.log("    ", JSON.stringify(moving));
			}
			if (options.out) {
				for (const [as, shot] of Object.entries(shots)) {
					writeFileSync(`${options.out}/${part.replace(/\W+/g, "-")}-${as}.png`, shot);
				}
			}
		} catch (error) {
			console.log(`${name} | ${part}: ${error.message.split("\n")[0]}`);
		}
		await context.close();
	}
}));
await browser.close();
process.exit(0);
