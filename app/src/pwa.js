// Installed app (D-007, D-027): registers the Service Worker, asks the
// browser to keep this origin's storage (offline cache and autosaves) and
// opens files passed by "Open with" in the file manager. On GitHub Pages it
// shows a one-time privacy notice (D-006). When the browser alters the
// pixels the app reads (Brave's fingerprinting protection) it says so (D-035).

/* global localize, undos */
import { open_from_file, show_error_message } from "./functions.js";
import { showMessageBox } from "./msgbox.js";
import { ask_about_unsaved } from "./sessions.js";
import { get_ui_family } from "./theme.js";

// WHY after "load": precaching downloads the whole app (~2.4 MB); starting it
// later keeps it from competing with the first start.
window.addEventListener("load", () => {
	if ("serviceWorker" in navigator) {
		navigator.serviceWorker.register("sw.js").catch((error) => {
			// Not fatal: the app works online without it (e.g. plain http on a LAN address).
			console.warn("Service Worker registration failed:", error);
		});
	}
	// WHY: without it the browser may evict the cache and autosaves under
	// storage pressure. Chromium grants or denies it silently, no prompt.
	navigator.storage?.persist?.().catch(() => { });
	show_start_windows();
});

/** One window at a time at the start, the one that matters most first. */
async function show_start_windows() {
	const asked = await ask_about_unsaved();
	if (!asked && !sessionStorage.getItem(LAUNCH_HANDLED_KEY) && await show_welcome_once()) {
		return;
	}
	show_hosting_notice();
	show_canvas_noise_notice();
}

// The welcome window (D-076): once per browser, at the first start in the Just UI or
// the first change to it. Not on a small screen, and not over a picture in progress.
const WELCOME_KEY = "jspaint just welcome shown";
/** @returns {Promise<boolean>} whether it is there now */
async function show_welcome_once() {
	try {
		if (get_ui_family() !== "just" || undos.length || localStorage.getItem(WELCOME_KEY) || !matchMedia("(width >= 600px) and (height >= 560px)").matches) {
			return false;
		}
		const { show_welcome } = await import("./just/just-welcome.js");
		localStorage.setItem(WELCOME_KEY, "1");
		show_welcome(take_hosting_notice());
		return true;
	} catch (error) {
		console.log("No welcome window:", error); // (nothing the app needs)
		return false;
	}
}
$(window).on("ui-family-change", (_event, family) => {
	if (family === "just" && document.readyState === "complete") {
		show_welcome_once();
	}
});

// "Open with" (manifest `file_handlers`, installed app only). With
// launch_type "multiple-clients" every file gets its own window, like MS
// Paint, so a launch brings at most one file. The window is a new, empty
// session, so opening the file replaces nothing.
// WHY the flag: Chromium hands the same launch to the page again after a
// reload; opening the file then would replace the edits restored from the
// autosave. sessionStorage lives as long as the window, across reloads.
const LAUNCH_HANDLED_KEY = "launch file opened";
window.launchQueue?.setConsumer(async ({ files }) => {
	const handle = files[0];
	if (!(handle instanceof FileSystemFileHandle)) return;
	if (sessionStorage.getItem(LAUNCH_HANDLED_KEY)) return;
	sessionStorage.setItem(LAUNCH_HANDLED_KEY, "1");
	try {
		open_from_file(await handle.getFile(), handle);
	} catch (error) {
		show_error_message(localize("File not found."), error);
	}
});

// For Project News in the Just UI (D-088).
/** (None: a private window, http, storage that is blocked - then asking for it fails, too.) */
const get_registration = async () => {
	try {
		return await navigator.serviceWorker?.getRegistration();
	} catch {
		return undefined;
	}
};
/**
 * Whether a newer version is on the disk already (it starts at the next launch, D-007). Asks nobody.
 * @returns {Promise<"resting" | "ready" | "unavailable">}
 */
export async function get_update_state() {
	const registration = await get_registration();
	return !registration ? "unavailable" : registration.waiting ? "ready" : "resting";
}
/** WHY a limit: the browser has none for a server that takes the question and stays silent (ms). */
const LONGEST_CHECK = 15000;
/**
 * Asks the server now.
 * @returns {Promise<"current" | "ready" | "failed" | "unavailable">}
 */
export async function check_for_updates() {
	const registration = await get_registration();
	if (!registration) {
		return "unavailable";
	}
	try {
		// (Until the answer is here: a new version may take as long as it needs to install.)
		await Promise.race([registration.update(), new Promise((_done, fail) => { setTimeout(fail, LONGEST_CHECK); })]);
	} catch {
		return "failed"; // (offline, or no answer)
	}
	const { installing } = registration;
	if (installing) {
		await new Promise((done) => { installing.addEventListener("statechange", done, { once: true }); });
	}
	return registration.waiting ? "ready" : installing ? "failed" : "current";
}

// D-006: on GitHub Pages every online launch asks GitHub for sw.js (update
// check), so GitHub sees the IP address. Say so once, on the first launch.
// Exported for the test, which cannot run the app on a github.io host.
const HOSTING_NOTICE_KEY = "github pages notice shown";
/**
 * The notice, if it is due; from then on it counts as shown.
 * @returns {string[]} its paragraphs
 */
function take_hosting_notice(hostname = location.hostname) {
	if (!hostname.endsWith(".github.io")) return [];
	try {
		if (localStorage.getItem(HOSTING_NOTICE_KEY)) return [];
		localStorage.setItem(HOSTING_NOTICE_KEY, "1");
	} catch {
		return []; // storage blocked: better no notice than one on every launch
	}
	return [
		localize("This copy of JuStPaint runs on GitHub Pages. While you are online, every launch checks for updates, so GitHub (Microsoft) sees your IP address."),
		localize("The app sends nothing else: your images stay on this device. To avoid GitHub, host your own copy (see the README)."),
	];
}
export function show_hosting_notice(hostname = location.hostname) {
	const paragraphs = take_hosting_notice(hostname);
	if (paragraphs.length) {
		showMessageBox({
			title: localize("Privacy"),
			iconID: "info",
			messageHTML: paragraphs.map((text) => `<p>${text}</p>`).join(""),
		});
	}
}

// D-035: Brave's fingerprinting protection ("farbling") changes a few pixels
// every time a page reads a canvas back. In JuStPaint that is every undo
// step, autosave and File > Save, so the image slowly gains noise; it also
// makes each read of a big image ~6x slower. Only the user can turn it off,
// per site. Checked at every start (one small canvas) until "Don't show again".
const CANVAS_NOISE_NOTICE_KEY = "canvas noise notice off";
/** @returns {boolean} the browser changes pixels read from a canvas */
export function canvas_readback_is_altered() {
	const canvas = document.createElement("canvas");
	// WHY 100x100: Brave altered 239 of these 10000 gray pixels (D-035); a
	// much smaller canvas could pass by chance.
	canvas.width = canvas.height = 100;
	const ctx = canvas.getContext("2d");
	if (!ctx) return false;
	ctx.fillStyle = "#808080";
	ctx.fillRect(0, 0, 100, 100);
	const { data } = ctx.getImageData(0, 0, 100, 100);
	for (let i = 0; i < data.length; i++) {
		if (data[i] !== (i % 4 === 3 ? 255 : 128)) return true;
	}
	return false;
}
export async function show_canvas_noise_notice() {
	try {
		if (localStorage.getItem(CANVAS_NOISE_NOTICE_KEY)) return;
	} catch {
		// storage blocked: still worth saying, the choice just isn't remembered
	}
	if (!canvas_readback_is_altered()) return;
	const { promise } = showMessageBox({
		title: localize("Fingerprinting Protection"),
		iconID: "warning",
		messageHTML: `
			<p>${localize("Your browser changes a few pixels every time JuStPaint reads the picture (fingerprinting protection). Autosave, File > Save and Undo add faint noise to your image, and big images open slower.")}</p>
			<p>${localize("In Brave: open JuStPaint in a browser tab, click the Brave Shields icon (the lion) in the address bar and turn off fingerprinting blocking for this site. This also covers the installed app. JuStPaint never sends anything anywhere, so nobody can use this to track you.")}</p>
		`,
		buttons: [
			{ label: localize("OK"), value: "ok", default: true },
			{ label: localize("Don't show again"), value: "never" },
		],
	});
	if (await promise === "never") {
		try {
			localStorage.setItem(CANVAS_NOISE_NOTICE_KEY, "1");
		} catch {
			// storage blocked: it shows again next time
		}
	}
}
