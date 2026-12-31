// Remove background (D-105): what goes and what stays, on pictures whose right answer is known.
/* global current_history_node, main_canvas, main_ctx, selection, transparency, undos */
import { test, expect } from "./fixtures.js";
import { changeOfPicture, keepPicture, openJust } from "./helpers.js";

/** @typedef {(x: CanvasRenderingContext2D, W: number, H: number) => void} Drawing */
/** Draws on the canvas in one step. @param {Drawing} drawing its text goes to the page: it knows nothing from out here */
const draw = async (page, drawing, [width, height] = [300, 300]) => {
	await page.evaluate(`window.drawing = ${drawing}`);
	await page.evaluate(async ([width, height]) => {
		const f = await import("/src/functions.js");
		window.white = () => {
			main_ctx.fillStyle = "#fff";
			main_ctx.fillRect(0, 0, width, height);
		};
		f.resize_canvas_and_save_dimensions(width, height);
		f.undoable({ name: "Test" }, () => {
			main_ctx.save();
			window.drawing(main_ctx, width, height);
			main_ctx.restore();
		});
	}, [width, height]);
};
/** How opaque the picture is at some places: "0", "255" or "part". */
const opacity = (page, places) => page.evaluate((places) => places.map(([x, y]) => {
	const [, , , a] = main_canvas.getContext("2d").getImageData(x, y, 1, 1).data;
	return a < 6 ? 0 : a > 249 ? 255 : "part";
}), places);
const steps = (page) => page.evaluate(() => undos.length);
const press = async (page) => {
	const before = await steps(page);
	await page.getByRole("button", { name: "Remove background" }).click();
	await expect.poll(() => steps(page)).toBe(before + 1);
};
/** A drawing of three colors with a white page in it, and an "O" of one ink. */
const PAGE_AND_LETTER = (x) => {
	window.white();
	x.fillStyle = "#c33";
	x.fillRect(30, 60, 60, 80);
	x.strokeStyle = "#123";
	x.lineWidth = 6;
	x.strokeRect(80, 40, 90, 110);
	x.fillStyle = "#3a7";
	x.fillRect(100, 60, 30, 20);
	x.beginPath();
	x.ellipse(230, 200, 30, 40, 0, 0, 7);
	x.lineWidth = 12;
	x.stroke();
};

test("one click: the background and the inside of a letter go, a white page stays; one Undo brings all back", async ({ page }) => {
	const asked = [];
	page.on("request", (request) => { asked.push(request.url().split("/").pop()); });
	await openJust(page);
	await draw(page, PAGE_AND_LETTER);
	expect(asked).not.toContain("just-remove-background.js"); // (it comes with the first click)
	await keepPicture(page);
	await press(page);
	//                       corner    page        red       letter's ink  inside the letter
	expect(await opacity(page, [[5, 5], [140, 120], [50, 100], [230, 160], [230, 200]])).toEqual([0, 255, 255, 255, 0]);
	expect(await page.evaluate(() => transparency)).toBe(true);
	expect(await page.evaluate(() => document.documentElement.classList.contains("just-busy"))).toBe(false);
	await page.keyboard.press("Control+z");
	expect(await changeOfPicture(page)).toBeLessThan(6);
	expect(await page.evaluate(() => transparency)).toBe(false);
	await page.keyboard.press("Control+y");
	expect(await opacity(page, [[5, 5], [140, 120]])).toEqual([0, 255]);
	expect(await page.evaluate(() => transparency)).toBe(true);
});

test("a second click on what is cut out already says so, and changes nothing", async ({ page }) => {
	await openJust(page);
	await draw(page, PAGE_AND_LETTER);
	await press(page);
	await keepPicture(page);
	const before = await steps(page);
	await page.getByRole("button", { name: "Remove background" }).click();
	await expect(page.locator(".message-box")).toContainText("There is no plain background to remove here.");
	expect(await steps(page)).toBe(before);
	expect(await changeOfPicture(page)).toBeLessThan(6);
});

test("a picture without a background: a message, no step", async ({ page }) => {
	await openJust(page);
	await draw(page, (x) => {
		for (let i = 0; i < 900; i++) {
			x.fillStyle = `hsl(${i * 47 % 360} 80% ${20 + i * 31 % 60}%)`;
			x.fillRect(i % 30 * 10, Math.floor(i / 30) * 10, 10, 10);
		}
	});
	const before = await steps(page);
	await page.getByRole("button", { name: "Remove background" }).click();
	await expect(page.locator(".message-box")).toBeVisible();
	expect(await steps(page)).toBe(before);
	expect(await page.evaluate(() => transparency)).toBe(false);
});

test("a selection: only its own pixels, the picture around it stays", async ({ page }) => {
	await openJust(page);
	await draw(page, (x) => {
		window.white();
		x.fillStyle = "#26c";
		x.fillRect(100, 100, 60, 60);
		x.fillRect(220, 220, 30, 30);
	});
	await page.locator(".just-group-selection .just-split-main").click();
	await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
	const box = await page.locator(".main-canvas").boundingBox();
	const zoom = box.width / 300;
	await page.mouse.move(box.x + 80 * zoom, box.y + 80 * zoom);
	await page.mouse.down();
	await page.mouse.move(box.x + 180 * zoom, box.y + 180 * zoom, { steps: 5 });
	await page.mouse.up();
	await press(page);
	const [corner, middle] = await page.evaluate(() => [[2, 2], [50, 50]].map(([x, y]) => selection.source_canvas.getContext("2d").getImageData(x, y, 1, 1).data[3]));
	expect(corner).toBeLessThan(6);
	expect(middle).toBeGreaterThan(249);
	expect(await opacity(page, [[5, 5], [230, 230], [90, 90]])).toEqual([255, 255, 255]);
	expect(await page.evaluate(() => [transparency, current_history_node.name])).toEqual([false, "Remove background (Selection)"]);
	await page.evaluate(async () => (await import("/src/functions.js")).show_document_history());
	await expect(page.locator(".just-history-step > .just-icon use").last()).toHaveAttribute("href", /#remove-background$/);
});

test("a free-form selection: the color along its outline goes, twice is no harm", async ({ page }) => {
	await openJust(page);
	await draw(page, (x) => {
		window.white();
		x.fillStyle = "#26c";
		x.fillRect(60, 60, 40, 40);
	});
	await page.locator(".just-group-selection .just-split-more").click();
	await page.locator(".just-flyout:visible .just-flyout-item", { hasText: "Free-form" }).click();
	await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
	const box = await page.locator(".main-canvas").boundingBox();
	const zoom = box.width / 300;
	await page.mouse.move(box.x + 20 * zoom, box.y + 20 * zoom);
	await page.mouse.down();
	for (const [x, y] of [[230, 30], [30, 230], [20, 20]]) {
		await page.mouse.move(box.x + x * zoom, box.y + y * zoom, { steps: 8 });
	}
	await page.mouse.up();
	await expect(page.locator(".selection-outline")).toBeVisible();
	const alpha = () => page.evaluate(() => [[20, 20], [55, 55]].map(([x, y]) => Math.round(selection.source_canvas.getContext("2d").getImageData(x, y, 1, 1).data[3] / 255)));
	expect(await alpha()).toEqual([1, 1]);
	await press(page);
	expect(await alpha()).toEqual([0, 1]);
	await expect(page.locator(".selection-outline")).toBeVisible();
	await page.getByRole("button", { name: "Remove background" }).click();
	await expect(page.locator(".message-box")).toBeVisible();
	expect(await alpha()).toEqual([0, 1]);
});

test("on layers: only the active one, also a picture that is smaller than its layer; a hidden one stays", async ({ page }) => {
	await openJust(page);
	await draw(page, (x, W, H) => {
		x.fillStyle = "#fc0";
		x.fillRect(0, 0, W, H);
	});
	await page.evaluate(async () => {
		const f = await import("/src/functions.js");
		const { empty_picture } = await import("/src/picture-snapshots.js");
		f.change_layers("New layer", (layers) => ({ ...layers, list: [...layers.list, { hidden: false, picture: empty_picture(300, 300) }], active: 1 }));
		f.undoable({ name: "Test" }, () => {
			main_ctx.fillStyle = "#fff";
			main_ctx.fillRect(50, 50, 120, 120);
			main_ctx.fillStyle = "#26c";
			main_ctx.fillRect(90, 90, 40, 40);
		});
	});
	const seen = () => page.evaluate(async () => {
		const { whole_canvas } = await import("/src/layers.js");
		return [[60, 60], [110, 110], [250, 250]].map(([x, y]) => [...whole_canvas().getContext("2d").getImageData(x, y, 1, 1).data].map((v) => Math.round(v / 51) * 51).join());
	});
	expect(await seen()).toEqual(["255,255,255,255", "51,102,204,255", "255,204,0,255"]);
	await press(page);
	expect(await seen()).toEqual(["255,204,0,255", "51,102,204,255", "255,204,0,255"]);
	// Hidden: nobody would see what happens.
	await page.evaluate(async () => { (await import("/src/functions.js")).change_layers("Hide layer", (layers) => ({ ...layers, list: layers.list.map((layer, i) => ({ ...layer, hidden: i === 1 })) })); });
	const before = await steps(page);
	await page.getByRole("button", { name: "Remove background" }).click();
	await page.waitForTimeout(300);
	expect(await steps(page)).toBe(before);
	await expect(page.locator(".message-box")).toHaveCount(0);
});

test("one layer after the other, with no step between them", async ({ page }) => {
	await openJust(page);
	const paint = (color) => page.evaluate(async (color) => {
		(await import("/src/functions.js")).undoable({ name: "Test" }, () => {
			main_ctx.fillStyle = "#fff";
			main_ctx.fillRect(0, 0, main_canvas.width, main_canvas.height);
			main_ctx.fillStyle = color;
			main_ctx.fillRect(90, 90, 40, 40);
		});
	}, color);
	await paint("#c22");
	await page.evaluate(async () => {
		const { empty_picture } = await import("/src/picture-snapshots.js");
		(await import("/src/functions.js")).change_layers("New layer", (layers) => ({ ...layers, list: [...layers.list, { hidden: false, picture: empty_picture(main_canvas.width, main_canvas.height) }], active: 1 }));
	});
	await paint("#26c");
	const corner = () => page.evaluate(() => main_ctx.getImageData(5, 5, 1, 1).data[3]);
	await press(page);
	expect(await corner()).toBe(0);
	await page.evaluate(async () => { (await import("/src/functions.js")).select_layer(0); });
	expect(await corner()).toBe(255);
	await press(page);
	expect(await corner()).toBe(0);
	await expect(page.locator(".message-box")).toHaveCount(0);
});

/** What a click would do to pieces of other shapes, made in the page. @type {[string, (x: CanvasRenderingContext2D) => void, (number | "part")[] | null][]} */
const PIECES = [
	// (a lasso that was pasted: it has lost its outline)
	["a round piece of a plain picture", (x) => {
		x.arc(150, 150, 140, 0, 7);
		x.clip();
		window.white();
		x.fillStyle = "#c22";
		x.fillRect(110, 110, 80, 80);
	}, [0, 255]],
	["a piece that was turned", (x) => {
		x.translate(150, 150);
		x.rotate(0.5);
		x.fillStyle = "#fff";
		x.fillRect(-100, -100, 200, 200);
		x.fillStyle = "#c22";
		x.fillRect(-40, -40, 80, 80);
	}, [0, 255]],
	["a drawing that was cut out before", (x) => {
		x.fillStyle = "#fc3";
		x.strokeStyle = "#123";
		x.lineWidth = 6;
		x.beginPath();
		x.arc(150, 150, 120, 0, 7);
		x.fill();
		x.stroke();
	}, null],
];
for (const [name, drawing, expected] of PIECES) {
	test(`pieces without a box or an outline: ${name}`, async ({ page }) => {
		await openJust(page);
		await page.evaluate(`window.drawing = ${drawing}`);
		const found = await page.evaluate(async () => {
			const { find_cut } = await import("/src/just/just-remove-background.js");
			const { make_canvas } = await import("/src/helpers.js");
			const canvas = make_canvas(300, 300);
			window.white = () => {
				canvas.ctx.fillStyle = "#fff";
				canvas.ctx.fillRect(0, 0, 300, 300);
			};
			canvas.ctx.save();
			canvas.ctx.beginPath();
			window.drawing(canvas.ctx);
			canvas.ctx.restore();
			const cut = find_cut(canvas, null);
			cut?.(canvas.ctx);
			return cut && [[150, 60], [150, 150]].map(([x, y]) => {
				const [, , , a] = canvas.ctx.getImageData(x, y, 1, 1).data;
				return a < 6 ? 0 : a > 249 ? 255 : "part";
			});
		});
		expect(found).toEqual(expected);
	});
}

test("a wide lasso around a ring: its inside goes, too", async ({ page }) => {
	await openJust(page);
	const alpha = await page.evaluate(async () => {
		const { find_cut } = await import("/src/just/just-remove-background.js");
		const { make_canvas } = await import("/src/helpers.js");
		const [canvas, shape] = [make_canvas(400, 120), make_canvas(400, 120)];
		for (const { ctx } of [canvas, shape]) {
			ctx.fillStyle = "#fff";
			ctx.beginPath();
			ctx.ellipse(200, 60, 198, 58, 0, 0, 7);
			ctx.fill();
		}
		canvas.ctx.lineWidth = 10;
		canvas.ctx.beginPath();
		canvas.ctx.arc(200, 60, 30, 0, 7);
		canvas.ctx.stroke();
		find_cut(canvas, shape)?.(canvas.ctx);
		const { data } = canvas.ctx.getImageData(0, 0, 400, 120);
		// (Nothing is left along the lasso either.)
		return { inside: data[(60 * 400 + 200) * 4 + 3], left: data.filter((v, i) => i % 4 === 3 && v > 5 && i / 4 % 400 < 150).length };
	});
	expect(alpha).toEqual({ inside: 0, left: 0 });
});

/** Pictures, and places that go (0) or stay (255). @type {[string, Drawing, [number, number, 0 | 255][]][]} */
const PICTURES = [
	["bold letters in a line", (x) => {
		window.white();
		x.fillStyle = "#1b4fd6";
		x.font = "bold 90px sans-serif";
		x.fillText("OOO", 40, 180);
	}, [[5, 5, 0], [75, 147, 0]]],
	["a sign with a text: its paper stays", (x) => {
		window.white();
		x.strokeStyle = x.fillStyle = "#c22";
		x.lineWidth = 6;
		x.strokeRect(30, 80, 240, 120);
		x.font = "bold 62px sans-serif";
		x.fillText("STOP", 62, 162);
	}, [[10, 10, 0], [45, 95, 255], [255, 185, 255]]],
	["a mark on a badge stays", (x) => {
		window.white();
		x.fillStyle = "#29a9ea";
		x.beginPath();
		x.arc(150, 150, 110, 0, 7);
		x.fill();
		x.fillStyle = "#fff";
		x.fillRect(120, 120, 50, 50);
	}, [[5, 5, 0], [145, 145, 255], [70, 150, 255]]],
	["on a color, every closed part of that color goes", (x, W, H) => {
		for (const [color, ...box] of [["#3aa655", 0, 0, W, H], ["#c33", 50, 50, 200, 200], ["#fff", 70, 70, 60, 60], ["#3aa655", 170, 170, 50, 50]]) {
			x.fillStyle = color;
			x.fillRect(...box);
		}
	}, [[5, 5, 0], [100, 100, 255], [195, 195, 0], [60, 200, 255]]],
	["a gradient: what has another color than beside it stays", (x, W, H) => {
		const gradient = x.createLinearGradient(0, 0, 0, H);
		gradient.addColorStop(0, "#fff");
		gradient.addColorStop(1, "#808a94");
		for (const [color, ...box] of [[gradient, 0, 0, W, H], ["#c33", 60, 60, 180, 180], ["#e8eaec", 100, 170, 100, 50]]) {
			x.fillStyle = color;
			x.fillRect(...box);
		}
	}, [[5, 5, 0], [295, 295, 0], [150, 195, 255], [80, 80, 255]]],
	["a soft shadow goes with the background", (x) => {
		window.white();
		x.filter = "blur(9px)";
		x.fillStyle = "rgba(0,0,0,.35)";
		x.beginPath();
		x.ellipse(150, 235, 90, 14, 0, 0, 7);
		x.fill();
		x.filter = "none";
		x.fillStyle = "#b52";
		x.beginPath();
		x.arc(150, 140, 85, 0, 7);
		x.fill();
	}, [[5, 5, 0], [150, 262, 0], [230, 240, 0], [150, 140, 255]]],
	["a person whom the lower edge cuts off stays whole", (x) => {
		window.white();
		x.fillStyle = "#26c";
		x.fillRect(90, 150, 120, 150);
		x.fillStyle = "#eb8";
		x.beginPath();
		x.arc(150, 100, 45, 0, 7);
		x.fill();
	}, [[5, 5, 0], [5, 295, 0], [150, 297, 255], [150, 200, 255], [150, 100, 255]]],
	["a pattern of two colors goes, both of them", (x, W, H) => {
		for (let i = 0; i < W * H / 225; i++) {
			x.fillStyle = (i % 20 + Math.floor(i / 20)) % 2 ? "#fff" : "#ccc";
			x.fillRect(i % 20 * 15, Math.floor(i / 20) * 15, 15, 15);
		}
		x.fillStyle = "#26c";
		x.fillRect(100, 100, 100, 100);
	}, [[7, 7, 0], [22, 7, 0], [150, 20, 0], [150, 150, 255]]],
	["a dark object beside what is see-through already stays, with its outline", (x) => {
		window.white();
		x.fillStyle = "#080808";
		x.fillRect(0, 100, 120, 60);
		x.fillStyle = "#6e6e6e";
		x.fillRect(39, 200, 81, 50);
		x.fillStyle = "#e6e6e6";
		x.fillRect(41, 201, 78, 48);
		x.clearRect(0, 0, 40, 300);
	}, [[290, 5, 0], [20, 20, 0], [44, 130, 255], [100, 130, 255], [40, 225, 255], [80, 225, 255]]],
	["noise: no grains are left", (x, W, H) => {
		x.fillStyle = "#c8c4bc";
		x.fillRect(0, 0, W, H);
		x.fillStyle = "#a42";
		x.fillRect(100, 100, 100, 100);
		const image = x.getImageData(0, 0, W, H);
		let seed = 1;
		for (let i = 0; i < image.data.length; i++) {
			if (i % 4 === 0) {
				seed = seed * 16807 % 2147483647;
			}
			if (i % 4 < 3) {
				image.data[i] += (seed / 2147483647 - 0.5) * 36;
			}
		}
		x.putImageData(image, 0, 0);
	}, [[5, 5, 0], [150, 150, 255]]],
];
for (const [name, drawing, places] of PICTURES) {
	test(`what goes: ${name}`, async ({ page }) => {
		await openJust(page);
		await draw(page, drawing);
		await press(page);
		expect(await opacity(page, places.map(([x, y]) => [x, y]))).toEqual(places.map(([, , a]) => a));
		if (name.startsWith("noise")) {
			const left = await page.evaluate(() => main_canvas.getContext("2d").getImageData(0, 0, 300, 90).data.filter((v, i) => i % 4 === 3 && v > 5).length);
			expect(left).toBe(0);
		}
	});
}

test("the rim is a mix no more: part transparent, in the object's own color, and the inside is not touched", async ({ page }) => {
	await openJust(page);
	await draw(page, (x) => {
		window.white();
		x.fillStyle = "#c00000";
		x.beginPath();
		x.arc(150, 150, 90, 0, 7);
		x.fill();
	});
	await press(page);
	const { rim, palest, inside } = await page.evaluate(() => {
		const { data } = main_canvas.getContext("2d").getImageData(0, 0, 300, 300);
		let [rim, palest] = [0, 0];
		for (let i = 0; i < data.length; i += 4) {
			if (data[i + 3] > 60 && data[i + 3] < 250) { rim++; palest = Math.max(palest, data[i + 1]); }
		}
		return { rim, palest, inside: [...data.slice((150 * 300 + 150) * 4, (150 * 300 + 150) * 4 + 4)] };
	});
	expect(rim).toBeGreaterThan(100); // (soft, not a staircase)
	expect(palest).toBeLessThan(40); // (white would be 255: a halo)
	expect(inside.map((v) => Math.round(v / 8) * 8)).toEqual([192, 0, 0, 256]);
});

test("a big page of text takes seconds at most", async ({ page }) => {
	test.setTimeout(60_000);
	await openJust(page);
	await draw(page, (x, _W, H) => {
		window.white();
		x.fillStyle = "#222";
		x.font = "18px sans-serif";
		for (let y = 40; y < H; y += 26) {
			for (let i = 0; i < 4; i++) {
				x.fillText("The quick brown fox jumps over the lazy dog", 30 + i * 470, y);
			}
		}
	}, [1920, 1080]);
	const ms = await page.evaluate(async () => {
		const { find_cut } = await import("/src/just/just-remove-background.js");
		const start = performance.now();
		if (!find_cut(main_canvas, null)) { throw new Error("no background found"); }
		return performance.now() - start;
	});
	expect(ms).toBeLessThan(5000); // (0.6 s alone; 1.4 s before it was made faster, and the tests share the processor)
});
