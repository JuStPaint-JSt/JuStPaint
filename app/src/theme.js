// @ts-check
// Three theme choices are not stylesheets: they follow the system light/dark
// setting, "system" with Modern Light / Modern Dark (D-032), "classic-system"
// with Classic Light / Classic Dark (D-092), "just-system" with Just Light /
// Just Dark (the Just UI's Settings > App theme > "Use system setting").
const SYSTEM_THEME = "system";
const CLASSIC_SYSTEM_THEME = "classic-system";
const JUST_SYSTEM_THEME = "just-system";
/** Their stylesheets, light and dark. @type {Record<string, [string, string]>} */
const SYSTEM_PAIRS = {
	[SYSTEM_THEME]: ["modern.css", "modern-dark.css"],
	[CLASSIC_SYSTEM_THEME]: ["classic.css", "dark.css"],
	[JUST_SYSTEM_THEME]: ["just-light.css", "just-dark.css"],
};
const JUST_THEMES = ["just-light.css", "just-dark.css"];
// D-008: only these ship (R09 removed Winter, Occult, Bubblegum).
const available_themes = Object.entries(SYSTEM_PAIRS).flat(2);
// D-067: for anyone who never chose a theme, the Just UI (Windows 11 Paint).
const default_theme = JUST_SYSTEM_THEME;
/** Whether this is a phone: Just has another layout there (D-090). (WHY not `screen`: Brave makes its size up.) */
const phone_query = matchMedia("(pointer: coarse) and ((width < 600px) or (height < 600px))");
window.phone_query = phone_query; // (for app-state.js, which is no module)
const theme_storage_key = "jspaint theme";
const href_for = (stylesheet) => `styles/themes/${stylesheet}`;
const system_dark = matchMedia("(prefers-color-scheme: dark)");
const stylesheet_for = (theme) => SYSTEM_PAIRS[theme]?.[Number(system_dark.matches)] ?? theme;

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
/** Whether files are opened and saved in the system's own windows (D-102): in Just on a computer, where the browser has them. */
const uses_system_windows = () => shown_family === "just" && !phone_query.matches && "showSaveFilePicker" in window;
// For CSS ([data-ui-family="just"]) and tests.
document.documentElement.dataset.uiFamily = get_ui_family();

// WHY: each UI family is imported only when it is used (D-036, D-048); start
// fetching the one to show now, in parallel with the app's scripts.
const FAMILY_MODULES = {
	just: ["src/just/just.js"],
	win98: ["src/win98-chrome.js", "src/win98-menus.js", "src/$ToolBox.js", "src/$ColorBox.js", "src/$Component.js", "src/edit-colors.js"],
};
if (phone_query.matches) {
	FAMILY_MODULES.just.push("src/just/just-phone.js", "styles/themes/just-phone.css");
}
for (const href of FAMILY_MODULES[get_ui_family()]) {
	const preload = document.createElement("link");
	preload.rel = href.endsWith(".css") ? "preload" : "modulepreload";
	preload.as = href.endsWith(".css") ? "style" : "script";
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
/** The first stylesheet is there (or failed): app.js builds and shows no interface before that. */
const first_theme_load = new Promise((resolve) => { theme_link.onload = theme_link.onerror = resolve; });
// What was measured or drawn before that does it again.
first_theme_load.then(() => { $(window).triggerHandler("theme-load"); });

update_not_for_modern_theme();
update_title_bar();

/** The stylesheet in use, e.g. "modern.css" (also when the choice is "system"). */
const get_theme = () => current_stylesheet;
/** The user's choice: "system" or a stylesheet name; for the Themes menu. */
const get_theme_choice = () => current_theme;
/** Whether the Win98 themes show their sprites as SVG (class "use-svg") or as raster images. */
const use_svg_sprites = () => (
	current_stylesheet === "modern.css" || current_stylesheet === "modern-dark.css" ?
		// only use raster when screen pixels line up with image pixels exactly
		(window.devicePixelRatio !== 1) :
		// with nearest neighbor scaling, favor raster at larger integer sizes as well, for retro look
		(window.devicePixelRatio >= 3 || (window.devicePixelRatio % 1) !== 0)
);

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
	// (first_theme_load: a link that is taken out while it loads would never tell.)
	Promise.all([loaded, prepared, first_theme_load]).then(() => {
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
		update_title_bar();
		$(window).triggerHandler("theme-load", [{ from_system }]);
		$(window).trigger("resize"); // not exactly, but get dynamic cursor to update its offset
	});
}

const set_theme = (theme) => {
	current_theme = theme;

	try {
		localStorage[theme_storage_key] = theme;
	} catch (_error) { /* ignore */ }

	apply_stylesheet(stylesheet_for(theme));
};

/** Extras > Themes > System: the look in use, Classic or Modern, from now on light or dark as the system (D-092). */
const set_system_theme = () => {
	set_theme(SYSTEM_PAIRS[CLASSIC_SYSTEM_THEME].includes(current_stylesheet) ? CLASSIC_SYSTEM_THEME : SYSTEM_THEME);
};
const is_system_theme = () => current_theme === SYSTEM_THEME || current_theme === CLASSIC_SYSTEM_THEME;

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
	if (current_theme in SYSTEM_PAIRS) {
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

/**
 * The title bar of the installed app takes the page's theme-color: in Just the
 * color of the window, so that it blends with the menu row as in Windows 11
 * (D-037); in the Win98 UI upstream's navy.
 */
function update_title_bar() {
	const color = { "just-light.css": "#f3f3f3", "just-dark.css": "#202020" }[current_stylesheet] ?? "#000080";
	// (Two of them, light and dark: right for a first start before this runs.)
	for (const meta of document.querySelectorAll("meta[name='theme-color']")) {
		meta.setAttribute("content", color);
	}
	// For the next start (title-bar.js). Not when it follows the system: that may have
	// changed by then, and the page has both colors.
	try {
		if (current_theme === JUST_SYSTEM_THEME) {
			localStorage.removeItem("jspaint title bar");
		} else {
			localStorage["jspaint title bar"] = color;
		}
	} catch { /* no storage */ }
}

export { CLASSIC_SYSTEM_THEME, JUST_SYSTEM_THEME, first_theme_load, get_theme, get_theme_choice, get_ui_family, is_system_theme, phone_query, set_system_theme, set_theme, set_ui_family_preparer, use_svg_sprites, use_win98_for_now, uses_system_windows };

