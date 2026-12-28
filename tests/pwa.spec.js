// Offline PWA (D-007, D-027): Service Worker precache, offline start and
// updates that wait for the next launch.
/* global main_canvas, main_ctx, showMessageBox */
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "./fixtures.js";
import { openApp, openJust, start_in, waitForAutosave } from "./helpers.js";
import { build } from "../scripts/build-libs.mjs";
import { generate } from "../scripts/gen-sw.mjs";

const APP = fileURLToPath(new URL("../app/", import.meta.url));

/** Waits until the Service Worker controls the page; returns cache facts. */
async function waitForOffline(page) {
	await page.waitForFunction(() => navigator.serviceWorker.controller);
	return page.evaluate(async () => {
		const keys = await caches.keys();
		const entries = keys.length ? (await (await caches.open(keys[0])).keys()).length : 0;
		return { keys, entries };
	});
}

test("app/sw.js is current (run `npm run sw` after changing app/)", () => {
	const { current, next } = generate();
	expect(current === next, "app/sw.js is stale").toBe(true);
});

test("app/lib/ is what vendor/ gives (run `npm run libs` after changing vendor/)", () => {
	for (const [path, content] of Object.entries(build())) {
		expect(readFileSync(join(APP, "lib", path), "utf8") === content, path).toBe(true);
	}
});

test("the Service Worker precaches the whole app, the app runs offline", async ({ page, context }) => {
	const swRequests = [];
	context.on("request", (request) => {
		if (request.serviceWorker()) swRequests.push(request.url());
	});
	await openApp(page);
	const { version, count } = generate();
	const { keys, entries } = await waitForOffline(page);
	expect(keys).toEqual([`paint ${new URL(page.url()).origin}/ ${version}`]);
	expect(entries).toBe(count);
	// The network guard (context.route) sees the worker's own requests too.
	expect(swRequests.length).toBeGreaterThanOrEqual(count);
	expect(swRequests.filter((url) => url.includes("main-screenshot"))).toEqual([]); // (only the install window shows it)

	await context.setOffline(true);
	await page.reload();
	await openApp(page);
	// Files loaded on demand come from the cache as well.
	await page.evaluate(() => localStorage.setItem("jspaint language", "pl"));
	await page.reload();
	await expect(page.locator(".menu-button", { hasText: "Plik" })).toBeVisible();
	await context.setOffline(false);
});

for (const family of ["win98", "just"]) {
	test(`the ${family} UI works offline, with everything that loads on first use (D-048)`, async ({ page, context }) => {
		await start_in(page, family === "just" ? "just-light.css" : "system");
		const ready = () => page.waitForFunction((family) => document.readyState === "complete" && document.querySelector(family === "just" ? ".just-toolbar" : ".tool.selected"), family);
		await page.goto("/");
		await ready();
		await waitForOffline(page);
		await context.setOffline(true);
		await page.reload();
		await ready();
		// Each of these loads its code now, from the cache.
		const sizes = await page.evaluate(async () => {
			const { write_image_file } = await import("/src/functions.js");
			const { load_script } = await import("/src/helpers.js");
			const out = {};
			for (const mime of ["image/png", "image/tiff", "image/x-bmp-8bpp"]) {
				out[mime] = await new Promise((resolve) => { write_image_file(main_canvas, mime, (blob) => resolve(blob.size)); });
			}
			await Promise.all([load_script("lib/anypalette-0.6.0.js"), load_script("lib/FileSaver.js"), load_script("lib/font-detective.js")]);
			showMessageBox({ message: "Test" }); // (and its sound)
			return out;
		});
		for (const [mime, size] of Object.entries(sizes)) {
			expect(size, mime).toBeGreaterThan(100);
		}
		if (family === "just") {
			// Windows that a start does not load.
			await page.keyboard.press("Escape"); // (the message above)
			await expect(page.locator(".message-box")).toHaveCount(0);
			for (const [open, title] of [[() => page.keyboard.press("Control+e"), "Image Properties"], [() => page.locator(".just-edit-colors").click(), "Edit colors"]]) {
				await open();
				await expect(page.locator("dialog[open] h2")).toHaveText(title);
				await page.keyboard.press("Escape");
				await expect(page.locator("dialog")).toHaveCount(0);
			}
			await page.locator(".just-open-settings").click();
			await page.locator(".just-settings-about").getByRole("button", { name: "Take the tour" }).click();
			await expect(page.locator("dialog.just-welcome")).toBeVisible();
			expect((await page.locator(".just-welcome-logo").boundingBox()).height).toBeLessThan(120); // (its styles are there: the file is 512 px high)
			await page.keyboard.press("Escape");
			await expect(page.locator("dialog")).toHaveCount(0);
			await page.keyboard.press("Escape");
			await page.keyboard.press("Shift+F10");
			await expect(page.locator(".just-context-menu:visible .menu-item")).toHaveCount(13);
			await page.keyboard.press("Escape");
			await page.getByRole("button", { name: "Remove background" }).click();
			await expect(page.locator(".message-box")).toContainText("no plain background"); // (an empty picture)
			await page.keyboard.press("Escape");
		}
		// The other family's code, never used before, loads offline too.
		await page.evaluate((theme) => import("/src/theme.js").then((m) => { m.set_theme(theme); }), family === "just" ? "classic.css" : "just-light.css");
		if (family === "just") {
			await expect(page.locator(".tool.selected")).toBeVisible();
			await expect(page.locator(".vertical > .menus")).toBeVisible();
		}
		await context.setOffline(false);
	});
}

test.describe("update and stopped server", () => {
	test.describe.configure({ mode: "default" }); // one after another: one port
	const PORT = 8711;
	let dir;
	let server;
	const startServer = () => {
		server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", dir], { stdio: ["ignore", "ignore", "pipe"] });
		server.stderr.resume(); // (its log)
	};
	test.use({ baseURL: `http://127.0.0.1:${PORT}/` });
	test.beforeEach(async () => {
		dir = mkdtempSync(join(tmpdir(), "paint-sw-"));
		cpSync(APP, dir, { recursive: true });
		startServer();
		await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/sw.js`).then((r) => r.status, () => 0)).toBe(200);
	});
	test.afterEach(() => {
		server?.kill();
		rmSync(dir, { recursive: true, force: true });
	});

	test("an update with a file of another version is not installed; the next try is (D-049)", async ({ page }) => {
		await openApp(page);
		const oldVersion = generate(dir).version;
		await waitForOffline(page);
		const file = join(dir, "PRIVACY.txt");
		const original = readFileSync(file, "utf8");
		writeFileSync(file, `${original}\nNew version.`);
		const next = generate(dir);
		next.write();
		// The server still hands out the old file for a while.
		writeFileSync(file, original);
		const update = () => page.evaluate(async () => {
			const registration = await navigator.serviceWorker.getRegistration();
			await registration.update().catch(() => { });
			await new Promise((resolve) => { setTimeout(resolve, 1500); });
			return { waiting: Boolean(registration.waiting), caches: await caches.keys() };
		});
		const refused = await update();
		expect(refused.waiting).toBe(false);
		expect(refused.caches.some((key) => key.endsWith(` ${oldVersion}`))).toBe(true);
		writeFileSync(file, `${original}\nNew version.`);
		// (Asked again: on a busy machine the install takes longer than update() waits.)
		await expect.poll(async () => (await update()).waiting, { timeout: 15_000 }).toBe(true);
	});

	test("What's new in Just: opening it asks nobody; Check for updates says how it is (D-088)", async ({ page }) => {
		await openJust(page);
		await waitForOffline(page);
		await page.waitForTimeout(3000); // (the browser's own check comes a while after the start)
		let asked = 0;
		const count_checks = () => {
			server.stderr.on("data", (lines) => { asked += String(lines).split("GET /sw.js").length - 1; });
		};
		count_checks();
		const status = page.locator(".just-news-updates [role=status]");
		const check = page.locator(".just-news-updates").getByRole("button", { name: "Check for updates" });
		const open_news = () => page.locator('.just-menu-row [data-tooltip="What\'s new"]').click();
		await open_news();
		await expect(page.locator(".just-news-updates h2")).toHaveText("JuStPaint 3.2.0");
		await expect(status).toHaveText("New versions install by themselves and start the next time you open the app.");
		await page.waitForTimeout(300);
		expect(asked).toBe(0);
		const { height } = await page.locator(".news-window").boundingBox();

		await check.click();
		await expect(status).toHaveText("Checking...");
		await expect(check).toHaveAttribute("aria-disabled", "true");
		await check.click({ force: true }); // (nothing: it is looking already)
		await page.keyboard.press("Delete"); // (the keys stay in the window, D-039)
		expect(await page.evaluate(() => Boolean(document.activeElement.closest(".news-window")))).toBe(true);
		await expect(status).toHaveText("You have the latest version.");
		await expect(check).toHaveAttribute("aria-disabled", "false");
		await expect.poll(() => asked).toBe(1);

		server.kill();
		await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/`).then(() => true, () => false)).toBe(false);
		await check.click();
		await expect(status).toHaveText("Could not check. Are you online?");

		writeFileSync(join(dir, "PRIVACY.txt"), "New version.");
		generate(dir).write();
		startServer();
		await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/sw.js`).then((r) => r.status, () => 0)).toBe(200);
		await check.click();
		await expect(status).toHaveText(/^A new version is ready\. It starts when you close all/, { timeout: 15_000 });
		await expect(check).toBeHidden();
		expect(await page.evaluate(() => Boolean(document.activeElement.closest(".news-window")))).toBe(true);
		expect((await page.locator(".news-window").boundingBox()).height).toBe(height);
		// Known without asking, the next time.
		await page.locator(".news-window .window-close-button").click();
		asked = 0;
		count_checks();
		await open_news();
		await expect(status).toHaveText(/^A new version is ready/);
		await page.waitForTimeout(300);
		expect(asked).toBe(0);
	});

	test("a new version waits for the next launch, then the app starts with the server stopped", async ({ page, context }) => {
		await openApp(page);
		const oldVersion = generate(dir).version;
		await waitForOffline(page);
		// Another copy of the app under the same origin keeps its cache.
		const otherCache = `paint http://127.0.0.1:${PORT}/other/ 0`;
		await page.evaluate((name) => caches.open(name), otherCache);

		// Deploy version B: a marker in index.html, sw.js regenerated.
		const indexPath = join(dir, "index.html");
		writeFileSync(indexPath, readFileSync(indexPath, "utf8").replace("<head>", '<head>\n\t<meta name="test-build" content="B">'));
		const next = generate(dir);
		next.write();

		// A reload in the open window finds and installs the update, but the
		// window keeps running A: files it loads later (here index.html) still
		// come from A, so versions never mix mid-session (no skipWaiting).
		await page.reload();
		await openApp(page);
		// (15 s: on a busy machine the install takes a while, as above.)
		await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)), { timeout: 15_000 }).toBe(true);
		await expect(page.locator('meta[name="test-build"]')).toHaveCount(0);
		expect(await page.evaluate(() => fetch("index.html").then((r) => r.text()))).not.toContain("test-build");

		// Next launch (every window of A closed): version B, old cache gone.
		await page.close();
		// WHY wait: the browser activates B (and drops A's cache) shortly
		// after the last window of A is gone; a window opened in that instant
		// would still get A. Real launches are seconds apart.
		await expect.poll(async () => {
			const found = await Promise.all(context.serviceWorkers().map((worker) => worker.evaluate(() => caches.keys()).catch(() => null)));
			return found.some((keys) => keys && !keys.some((key) => key.endsWith(` ${oldVersion}`)) && keys.some((key) => key.endsWith(` ${next.version}`)));
		}).toBe(true);
		const page2 = await context.newPage();
		await openApp(page2);
		await expect(page2.locator('meta[name="test-build"]')).toHaveCount(1);
		const { keys } = await waitForOffline(page2);
		expect(keys.sort()).toEqual([`paint http://127.0.0.1:${PORT}/ ${next.version}`, otherCache]);
		expect(next.version).not.toBe(oldVersion);

		// Server stopped: the next launch still works.
		server.kill();
		await page2.close();
		const page3 = await context.newPage();
		await openApp(page3);
		await expect(page3.locator('meta[name="test-build"]')).toHaveCount(1);
	});
});

// A Worker made from a file counts as a start of the app: the browser asks the server for a new
// version each time, so it could see when somebody draws (D-083).
test("Project News: a server that stays silent ends in \"Could not check\"; without a Service Worker it says so at once (D-088)", async ({ page }) => {
	await openJust(page);
	await waitForOffline(page);
	await page.clock.install();
	const state = await page.evaluate(async () => {
		ServiceWorkerRegistration.prototype.update = () => new Promise(() => {});
		window.checked = (await import("/src/pwa.js")).check_for_updates().then((result) => { window.result = result; });
	}).then(() => page.clock.runFor(16_000)).then(() => page.evaluate(async () => { await window.checked; return window.result; }));
	expect(state).toBe("failed");
	const states = await page.evaluate(async () => {
		const { check_for_updates, get_update_state } = await import("/src/pwa.js");
		const states = [];
		for (const get of [() => Promise.resolve(undefined), () => Promise.reject(new Error("The user denied permission to use Service Worker."))]) {
			navigator.serviceWorker.getRegistration = get;
			states.push(await get_update_state(), await check_for_updates());
		}
		return states;
	});
	expect(states).toEqual(["unavailable", "unavailable", "unavailable", "unavailable"]);
});

test("the autosave's Worker asks the server for nothing", async ({ page }) => {
	const workers = [];
	page.on("worker", (worker) => { workers.push(worker.url()); });
	await openApp(page);
	await page.evaluate(async () => {
		(await import("/src/functions.js")).undoable({ name: "Test" }, () => { main_ctx.fillRect(10, 10, 50, 50); });
	});
	await waitForAutosave(page);
	expect(workers.length).toBeGreaterThan(0);
	expect(workers.filter((url) => !url.startsWith("blob:"))).toEqual([]);
});

// "Open with" (file_handlers): the OS launch itself needs the installed app
// (QA); this checks the launchQueue consumer with a real file handle.
test("a file from launchQueue opens in the app, once per window", async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, "launchQueue", {
			value: { setConsumer: (consumer) => { window.__launchConsumer = consumer; } },
		});
	});
	// Writes a width x height PNG to the origin private file system and
	// hands its handle to the app like a launch from "Open with".
	const launch = (size) => page.evaluate(async ([width, height]) => {
		const canvas = Object.assign(document.createElement("canvas"), { width, height });
		// Not blank: an empty canvas counts as data loss and pauses the autosave.
		const ctx = canvas.getContext("2d");
		ctx.fillStyle = "#c00";
		ctx.fillRect(0, 0, width, height);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
		const dir = await navigator.storage.getDirectory();
		const handle = await dir.getFileHandle(`opened-${width}x${height}.png`, { create: true });
		const writable = await handle.createWritable();
		await writable.write(blob);
		await writable.close();
		await window.__launchConsumer({ files: [handle] });
	}, size);

	const canvasSize = () => page.evaluate(() => [main_canvas.width, main_canvas.height]);

	await openApp(page);
	await launch([3, 2]);
	await expect(page).toHaveTitle(/opened-3x2\.png/);
	expect(await canvasSize()).toEqual([3, 2]);

	// Chromium repeats the launch after a reload: the autosave must win.
	// Wait for the autosave of the session the opened file started.
	await waitForAutosave(page);
	await page.reload();
	await expect.poll(canvasSize).toEqual([3, 2]);
	await launch([5, 5]);
	await page.waitForTimeout(500);
	expect(await canvasSize()).toEqual([3, 2]);
});

test("the manifest has no errors and the app is installable", async ({ page, context }) => {
	await openApp(page);
	const cdp = await context.newCDPSession(page);
	const { errors, data } = await cdp.send("Page.getAppManifest");
	expect(errors).toEqual([]);
	expect(JSON.parse(data).file_handlers).toHaveLength(1);
	const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
	// Playwright contexts are incognito-like, which alone blocks installing.
	expect(installabilityErrors.filter((e) => e.errorId !== "in-incognito")).toEqual([]);
});

// D-006. The tests cannot serve the app from a github.io host, so they call
// the notice with a hostname; on 127.0.0.1 nothing is shown at launch.
test("the GitHub Pages privacy notice shows once, only on github.io", async ({ page }) => {
	await openApp(page);
	const notice = page.locator(".window:visible", { hasText: "GitHub (Microsoft)" });
	await expect(notice).toHaveCount(0);
	const show = (hostname) => page.evaluate(async (hostname) => {
		(await import("./src/pwa.js")).show_hosting_notice(hostname);
	}, hostname);

	await show("example.org");
	await expect(notice).toHaveCount(0);
	await show("someone.github.io");
	await expect(notice).toHaveCount(1);
	await expect(notice.locator(".window-title")).toHaveText("Privacy");
	await notice.getByRole("button", { name: "OK" }).click();
	await expect(notice).toHaveCount(0);
	await show("someone.github.io");
	await page.waitForTimeout(300);
	await expect(notice).toHaveCount(0);
});

// scripts/gen-icons.sh writes 256-color palette PNGs with one alpha value per
// palette entry; ImageMagick's `PNG8:` output keeps only on/off transparency,
// which gives jagged edges (Phase 4 code review). oxipng may store an icon as
// RGBA instead (D-033 item 6), so the decoded pixels are checked, not tRNS.
// WHY about:blank: Brave farbles canvas reads on the app's origin (D-035).
test("app icons keep anti-aliased transparency", async ({ page }) => {
	await page.goto("about:blank");
	for (const size of [16, 32, 36, 48, 72, 96, 128, 144, 192, 512]) {
		const url = "data:image/png;base64," + readFileSync(join(APP, `images/icons/${size}x${size}.png`)).toString("base64");
		const levels = await page.evaluate(async (url) => {
			const img = new Image();
			img.src = url;
			await img.decode();
			const ctx = new OffscreenCanvas(img.width, img.height).getContext("2d");
			ctx.drawImage(img, 0, 0);
			const { data } = ctx.getImageData(0, 0, img.width, img.height);
			const alphas = new Set();
			for (let i = 3; i < data.length; i += 4) alphas.add(data[i]);
			return alphas.size;
		}, url);
		expect(levels, `${size}x${size}.png alpha levels`).toBeGreaterThan(2);
	}
});
