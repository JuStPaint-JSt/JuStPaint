// The title bar of the installed app has the color of the chosen theme from the
// first moment. WHY a script of its own, before anything else in <head>: theme.js is a
// module, so it runs only after the whole page was read; until then the browser colored
// the title bar for the system's light or dark setting, and Just Dark on a light system
// started with a light flash. The first <meta name="theme-color"> that applies counts.
{
	let color;
	try {
		color = localStorage["jspaint title bar"]; // (theme.js keeps it)
	} catch { /* no storage: as the system */ }
	if (color) {
		const meta = document.createElement("meta");
		meta.name = "theme-color";
		meta.content = color;
		document.head.append(meta);
	}
}
