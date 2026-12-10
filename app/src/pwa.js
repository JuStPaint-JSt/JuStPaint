// Installed app (D-007, D-027): registers the Service Worker, asks the
// browser to keep this origin's storage (offline cache and autosaves) and
// opens files passed by "Open with" in the file manager.

/* global localize */
import { open_from_file, show_error_message } from "./functions.js";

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
