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
/**
 * The UI family on screen: the stylesheet's, once that has loaded (see
 * apply_stylesheet).
 */
let shown_family = ui_family_for(current_stylesheet);
/** The UI family in use. */
const get_ui_family = () => shown_family;
// For CSS ([data-ui-family="just"]) and tests.
document.documentElement.dataset.uiFamily = get_ui_family();

// WHY: each UI family is imported only when it is used (D-036, D-048); start
// fetching the one to show now, in parallel with the app's scripts.
const FAMILY_MODULES = {
	just: ["src/just/just.js"],
	win98: ["src/win98-chrome.js", "src/$ToolBox.js", "src/$ColorBox.js", "src/$Component.js", "src/edit-colors.js"],
};
for (const href of FAMILY_MODULES[get_ui_family()]) {
	const preload = document.createElement("link");
	preload.rel = "modulepreload";
	preload.href = href;
	document.head.appendChild(preload);
}

/** @type {HTMLLinkElement | undefined} */
let classic_controls_link;
let theme_link = document.createElement("link");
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
 * Gets a UI family ready to be shown (app.js: imports the Just UI).
 * @type {(family: "win98" | "just") => Promise<unknown> | undefined}
 */
let prepare_ui_family = () => undefined;
/** @param {(family: "win98" | "just") => Promise<unknown> | undefined} prepare */
const set_ui_family_preparer = (prepare) => {
	prepare_ui_family = prepare;
};

/** Counts the theme changes, so that only the last one is applied. */
let stylesheet_changes = 0;

/**
 * @param {string} stylesheet
 * @param {boolean} [from_system] the system light/dark setting changed, not the user's choice
 */
function apply_stylesheet(stylesheet, from_system = false) {
	current_stylesheet = stylesheet;
	const change = ++stylesheet_changes;
	const family = ui_family_for(stylesheet);

	const signal_theme_load = () => {
		$(window).triggerHandler("theme-load", [{ from_system }]);
		$(window).trigger("resize"); // not exactly, but get dynamic cursor to update its offset
	};

	// WHY a second link, applied only once loaded (Q42): the new family's
	// chrome has no styles until its stylesheet has loaded (the Just icons
	// filled the window for a few frames), and the old chrome looks broken
	// under the new stylesheet. A stylesheet whose media matches nothing is
	// still fetched, but not applied; once it (and the family's code) is
	// ready, stylesheet and chrome swap within one task, so no frame shows
	// a mix.
	const next_link = document.createElement("link");
	next_link.rel = "stylesheet";
	next_link.type = "text/css";
	next_link.media = "not all";
	next_link.href = href_for(stylesheet);
	const loaded = new Promise((resolve) => {
		// (A stylesheet that fails to load is applied anyway, as before.)
		next_link.onload = next_link.onerror = resolve;
	});
	theme_link.after(next_link);
	// (A family that fails to load reports it itself when shown: app.js.)
	const prepared = family === shown_family ? undefined : prepare_ui_family(family)?.catch(() => {});
	Promise.all([loaded, prepared]).then(() => {
		if (change !== stylesheet_changes) {
			next_link.remove(); // a later theme change took over
			return;
		}
		next_link.removeAttribute("media");
		next_link.id = "theme-link";
		theme_link.remove();
		theme_link = next_link;
		if (family !== shown_family) {
			shown_family = family;
			document.documentElement.dataset.uiFamily = family;
			// app.js swaps the chrome (menu bar, tool and color boxes, status bar).
			$(window).triggerHandler("ui-family-change", [family]);
		}
		update_not_for_modern_theme();
		signal_theme_load();
	});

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

/**
 * lib/98.css/98.custom-build.css: a custom build of 98.css
 * https://github.com/jdan/98.css for checkboxes, radio buttons, sliders, and
 * fieldsets, excluding e.g. scrollbars, buttons, and windows (already in
 * OS-GUI), and integrating with the theme CSS vars used by OS-GUI. Text
 * inputs and dropdowns are styled in classic.css. Only for the Classic
 * themes: Modern and Just have their own controls.
 * WHY a link made here, not in index.html (D-048): there the browser fetches
 * it even when it is disabled.
 */
function update_not_for_modern_theme() {
	const needed = current_stylesheet === "classic.css" || current_stylesheet === "dark.css";
	if (needed && !classic_controls_link) {
		classic_controls_link = document.createElement("link");
		classic_controls_link.rel = "stylesheet";
		classic_controls_link.type = "text/css";
		classic_controls_link.href = "lib/98.css/98.custom-build.css";
		theme_link.before(classic_controls_link); // (the theme overrides it)
	}
	if (classic_controls_link) {
		classic_controls_link.disabled = !needed;
	}
}

/** @param {string} theme */
const is_theme_available = (theme) => available_themes.includes(theme);

export { JUST_SYSTEM_THEME, SYSTEM_THEME, get_theme, get_theme_choice, get_ui_family, is_theme_available, set_theme, set_ui_family_preparer, use_win98_for_now };

