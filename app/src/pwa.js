// Offline install (D-007, D-027): registers the Service Worker and asks the
// browser to keep this origin's storage (offline cache and autosaves).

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
