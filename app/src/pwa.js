// Installed app (D-007, D-027): registers the Service Worker, asks the
// browser to keep this origin's storage (offline cache and autosaves) and
// opens files passed by "Open with" in the file manager. On GitHub Pages it
// shows a one-time privacy notice (D-006).

/* global localize */
import { open_from_file, show_error_message } from "./functions.js";
import { showMessageBox } from "./msgbox.js";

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
	show_hosting_notice();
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

// D-006: on GitHub Pages every online launch asks GitHub for sw.js (update
// check), so GitHub sees the IP address. Say so once, on the first launch.
// Exported for the test, which cannot run the app on a github.io host.
const HOSTING_NOTICE_KEY = "github pages notice shown";
export function show_hosting_notice(hostname = location.hostname) {
	if (!hostname.endsWith(".github.io")) return;
	try {
		if (localStorage.getItem(HOSTING_NOTICE_KEY)) return;
		localStorage.setItem(HOSTING_NOTICE_KEY, "1");
	} catch {
		return; // storage blocked: better no notice than one on every launch
	}
	showMessageBox({
		title: localize("Privacy"),
		iconID: "info",
		messageHTML: `
			<p>${localize("This copy of JuStPaint runs on GitHub Pages. While you are online, every launch checks for updates, so GitHub (Microsoft) sees your IP address.")}</p>
			<p>${localize("The app sends nothing else: your images stay on this device. To avoid GitHub, host your own copy (see the README).")}</p>
		`,
	});
}
