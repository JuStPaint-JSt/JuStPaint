// @ts-check
// D-032: "system" is a theme choice, not a stylesheet: it follows the system
// light/dark setting with Modern Light / Modern Dark. It is the default for
// anyone who never chose a theme (it replaced Modern Dark, D-008).
const SYSTEM_THEME = "system";
const default_theme = SYSTEM_THEME;
// D-008: only these four themes ship (R09 removed Winter, Occult, Bubblegum).
const available_themes = [SYSTEM_THEME, "classic.css", "dark.css", "modern.css", "modern-dark.css"];
// D-036: the "Just" UI (Windows 11 Paint) is unfinished until v2.0 stage F;
// until then only this dev flag offers its themes.
const JUST_THEMES = ["just-light.css", "just-dark.css"];
// Settings > App theme > "Use system setting" in the Just UI: like "system",
// but it follows the system with Just Light / Just Dark.
const JUST_SYSTEM_THEME = "just-system";
let just_enabled = false;
try {
	just_enabled = localStorage["jspaint dev just"] === "true";
} catch (_error) { /* ignore */ }
if (just_enabled) {
	available_themes.push(...JUST_THEMES, JUST_SYSTEM_THEME);
}
const theme_storage_key = "jspaint theme";
const href_for = (stylesheet) => `styles/themes/${stylesheet}`;
const system_dark = matchMedia("(prefers-color-scheme: dark)");
const stylesheet_for = (theme) => {
	if (theme === SYSTEM_THEME) {
		return system_dark.matches ? "modern-dark.css" : "modern.css";
	}
	if (theme === JUST_SYSTEM_THEME) {
		return system_dark.matches ? "just-dark.css" : "just-light.css";
	}
	return theme;
};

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

/**
 * D-031: the UI family follows the theme. "win98" = the four upstream themes
 * (Windows 98 Paint), "just" = Just Light / Just Dark (Windows 11 Paint).
 * @param {string} stylesheet
 * @returns {"win98" | "just"}
 */
const ui_family_for = (stylesheet) => JUST_THEMES.includes(stylesheet) ? "just" : "win98";
/** The UI family in use. */
const get_ui_family = () => ui_family_for(current_stylesheet);
// For CSS ([data-ui-family="just"]) and tests.
document.documentElement.dataset.uiFamily = get_ui_family();

// WHY: the Just UI is imported only when it is used (D-036); when it is the
// saved choice, start fetching it now, in parallel with the app's scripts.
if (get_ui_family() === "just") {
	const preload = document.createElement("link");
	preload.rel = "modulepreload";
	preload.href = "src/just/just.js";
	document.head.appendChild(preload);
}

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
	const old_family = get_ui_family();
	current_stylesheet = stylesheet;
	const family = get_ui_family();
	document.documentElement.dataset.uiFamily = family;
	if (family !== old_family) {
		// app.js swaps the chrome (menu bar, tool and color boxes, status bar).
		$(window).triggerHandler("ui-family-change", [family]);
	}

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

/**
 * Uses the Win98 look of "System" for this session, without saving it: the
 * fallback when the Just UI cannot load (app.js), so that the menus to
 * choose another theme are there.
 */
const use_win98_for_now = () => {
	apply_stylesheet(stylesheet_for(SYSTEM_THEME));
};

// The system setting can change while the app is open (e.g. KDE switching
// to dark in the evening); "system" follows it at once.
system_dark.addEventListener("change", () => {
	if (current_theme === SYSTEM_THEME || current_theme === JUST_SYSTEM_THEME) {
		apply_stylesheet(stylesheet_for(current_theme), true);
	}
});

function update_not_for_modern_theme() {
	const not_for_modern = /** @type {NodeListOf<HTMLLinkElement>} */(document.querySelectorAll("link.not-for-modern"));
	for (const link of not_for_modern) {
		// The Just themes have their own controls, like the Modern themes.
		link.disabled = current_stylesheet === "modern.css" || current_stylesheet === "modern-dark.css" || get_ui_family() === "just";
	}
}

/** @param {string} theme */
const is_theme_available = (theme) => available_themes.includes(theme);

export { JUST_SYSTEM_THEME, SYSTEM_THEME, get_theme, get_theme_choice, get_ui_family, is_theme_available, set_theme, use_win98_for_now };

