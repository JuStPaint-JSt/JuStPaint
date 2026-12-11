// @ts-check
// D-032: "system" is a theme choice, not a stylesheet: it follows the system
// light/dark setting with Modern Light / Modern Dark. It is the default for
// anyone who never chose a theme (it replaced Modern Dark, D-008).
const SYSTEM_THEME = "system";
const default_theme = SYSTEM_THEME;
// D-008: only these four themes ship (R09 removed Winter, Occult, Bubblegum).
const available_themes = [SYSTEM_THEME, "classic.css", "dark.css", "modern.css", "modern-dark.css"];
const theme_storage_key = "jspaint theme";
const href_for = (stylesheet) => `styles/themes/${stylesheet}`;
const system_dark = matchMedia("(prefers-color-scheme: dark)");
const stylesheet_for = (theme) =>
	theme === SYSTEM_THEME ? (system_dark.matches ? "modern-dark.css" : "modern.css") : theme;

let iid;
function wait_for_theme_loaded(theme, callback) {
	clearInterval(iid);
	iid = setInterval(() => {
		const theme_loaded =
			getComputedStyle(document.documentElement)
				.getPropertyValue("--theme-loaded")
				.replace(/['"]+/g, "").trim();
		if (theme_loaded === theme) {
			clearInterval(iid);
			callback();
		}
	}, 15);
}

let current_theme;
try {
	current_theme = localStorage[theme_storage_key];
} catch (error) {
	console.error(error);
}
// WHY: a theme removed in R09 may still be saved from an older version; its
// CSS is gone, so it would never load and leave the app unstyled.
if (!available_themes.includes(current_theme)) {
	current_theme = default_theme;
}

/** The stylesheet in use: what "system" resolved to, or the chosen theme. */
let current_stylesheet = stylesheet_for(current_theme);

const theme_link = document.createElement("link");
theme_link.rel = "stylesheet";
theme_link.type = "text/css";
theme_link.href = href_for(current_stylesheet);
theme_link.id = "theme-link";
document.head.appendChild(theme_link);

update_not_for_modern_theme();

/** The stylesheet in use, e.g. "modern.css" (also when the choice is "system"). */
const get_theme = () => current_stylesheet;
/** The user's choice: "system" or a stylesheet name; for the Themes menu. */
const get_theme_choice = () => current_theme;

/**
 * @param {string} stylesheet
 * @param {boolean} [from_system] the system light/dark setting changed, not the user's choice
 */
function apply_stylesheet(stylesheet, from_system = false) {
	current_stylesheet = stylesheet;

	const signal_theme_load = () => {
		$(window).triggerHandler("theme-load", [{ from_system }]);
		$(window).trigger("resize"); // not exactly, but get dynamic cursor to update its offset
	};

	wait_for_theme_loaded(stylesheet, signal_theme_load);
	theme_link.href = href_for(stylesheet);

	update_not_for_modern_theme();

	signal_theme_load();
}

const set_theme = (theme) => {
	current_theme = theme;

	try {
		localStorage[theme_storage_key] = theme;
	} catch (_error) { /* ignore */ }

	apply_stylesheet(stylesheet_for(theme));
};

// The system setting can change while the app is open (e.g. KDE switching
// to dark in the evening); "system" follows it at once.
system_dark.addEventListener("change", () => {
	if (current_theme === SYSTEM_THEME) {
		apply_stylesheet(stylesheet_for(SYSTEM_THEME), true);
	}
});

function update_not_for_modern_theme() {
	const not_for_modern = /** @type {NodeListOf<HTMLLinkElement>} */(document.querySelectorAll("link.not-for-modern"));
	for (const link of not_for_modern) {
		link.disabled = current_stylesheet === "modern.css" || current_stylesheet === "modern-dark.css";
	}
}

export { SYSTEM_THEME, get_theme, get_theme_choice, set_theme };

