// @ts-check
/* global $G, AccessKeys, are_you_sure, exit_fullscreen_if_ios, show_error_message, showMessageBox */

// const { are_you_sure, exit_fullscreen_if_ios, show_error_message } = require("./functions.js");
// const { $G } = require("./helpers.js");
// const { showMessageBox } = require("./msgbox.js");
// These globals (at least $G) may not exist yet.
// const { are_you_sure, exit_fullscreen_if_ios, show_error_message, $G, showMessageBox } = window;

((exports) => {
	let localizations = {};
	/**
	 * @param {string} english_text - The English text to localize
	 * @param  {...string} interpolations - Strings to replace %1, %2, etc.
	 * @returns {string} - Text in the current language
	 */
	function localize(english_text, ...interpolations) {
		function find_localization(english_text) {
			if (AccessKeys.has(english_text)) {
				const without_hotkey = AccessKeys.remove(english_text);
				if (localizations[without_hotkey]) {
					// WHY: upstream returned these without the "&", so Alt+letter did
					// nothing in Polish (D-024 Amendment). The English access key is
					// kept: marked in the translation if it has that letter, otherwise
					// added as a " (&X)" suffix, like localized Windows does.
					const hotkey_def = AccessKeys.get(english_text);
					const text = AccessKeys.remove(localizations[without_hotkey]);
					const index = text.toUpperCase().indexOf(hotkey_def);
					if (index > -1) {
						return `${text.slice(0, index)}&${text.slice(index)}`;
					}
					return `${text} (&${hotkey_def})`;
				}
			}
			if (localizations[english_text]) {
				return localizations[english_text];
			}
			return english_text;
		}
		function interpolate(text, interpolations) {
			for (let i = 0; i < interpolations.length; i++) {
				text = text.replace(`%${i + 1}`, () => interpolations[i]); // (a function: "$&" in a file name is no pattern)
			}
			return text;
		}
		return interpolate(find_localization(english_text), interpolations);
	}

	const language_storage_key = "jspaint language";
	// @ts-ignore
	const accepted_languages = Array.from(navigator.languages || [navigator.language || navigator.userLanguage]);
	try {
		if (localStorage[language_storage_key]) {
			accepted_languages.unshift(localStorage[language_storage_key]);
		}
	} catch (_error) {
		// if there's no localStorage access, you can still configure the language via system settings, theoretically
		// TODO: also via URL?
	}

	var language_to_default_region = {
		en: "US",
		pl: "PL",
	};

	function get_language_emoji(locale) {
		var split = locale.toUpperCase().split(/-|_/);
		var lang = split.shift();
		var code = split.pop();

		if (!/^[A-Z]{2}$/.test(code)) {
			code = language_to_default_region[lang.toLowerCase()];
		}

		if (!code) {
			return "";
		}

		const a = String.fromCodePoint(code.codePointAt(0) - 0x41 + 0x1F1E6);
		const b = String.fromCodePoint(code.codePointAt(1) - 0x41 + 0x1F1E6);
		return a + b;
	}

	const base_language = "en";
	// D-024: only English and Polish ship; the other upstream translations, the
	// RTL layout and the dev script that generated `localization/*/localizations.js`
	// from Windows 98 resource files were removed (R08). New UI strings get a Polish
	// entry by hand in `localization/pl/localizations.js`.
	const available_languages = ["en", "pl"];
	// spell-checker:disable
	const language_names = {
		// "639-1": [["ISO language name"], ["Native name (endonym)"]],
		en: [["English"], ["English"]],
		pl: [["Polish"], ["Polski"]],
	};
	// spell-checker:enable

	function get_iso_language_name(language) {
		return language_names[language][0][0];
	}
	function get_language_endonym(language) {
		return language_names[language][1][0];
	}

	let current_language = base_language;
	for (const accepted_language of accepted_languages) {
		if (available_languages.indexOf(accepted_language) !== -1) {
			current_language = accepted_language;
			break;
		}
	}

	function get_language() {
		return current_language;
	}
	function load_language(language) {
		// const prev_language = current_language;

		// WHY kept after the RTL stylesheet swap was removed (R08): this fires
		// "theme-load" once the layout stylesheets have loaded at startup (theme.js
		// fires it only on a theme change); handles and tool options re-measure on it.
		const stylesheets = [...document.querySelectorAll(".flippable-layout-stylesheet")];
		for (const stylesheet of stylesheets) {
			const href = stylesheet.getAttribute("href");
			// hack to wait for stylesheet to load
			const img = document.createElement("img");
			img.onerror = () => {
				$(() => {
					$G.triggerHandler("theme-load"); // signal layout change
				});
			};
			img.src = href;
		}

		if (language === base_language) {
			localizations = {};
			current_language = base_language;
			return;
		}
		// fetch(`localization/${language}/localizations.json`)
		// .then((response)=> response.json())
		// .then((new_localizations)=> {
		// 	localizations = new_localizations;
		// 	current_language = language;
		// }).catch((error)=> {
		// 	show_error_message(`Failed to load localizations for ${language_names[language]}.`, error);
		// 	current_language = prev_language;
		// });
		const src = `localization/${language}/localizations.js`;
		document.write(`<script src="${src}"></${""/*(avoiding ending script tag if inlined in HTML)*/}script>`);
	}
	// JSONP callback in the localization files
	window.loaded_localizations = function loaded_localizations(language, mapping) {
		localizations = mapping;
		current_language = language;
		document.documentElement.lang = language; // (else the browser offers to translate the app)
	};
	function set_language(language) {
		showMessageBox({
			title: localize("Reload Required"),
			message: localize("The application needs to reload to change the language."),
			buttons: [
				{ label: localize("OK"), value: "reload", default: true },
				{ label: localize("Cancel"), value: "cancel" },
			],
			windowOptions: {
				innerWidth: 450,
			},
		}).then((result) => {
			if (result === "reload") {
				are_you_sure(() => {
					try {
						localStorage[language_storage_key] = language;
						exit_fullscreen_if_ios();
						location.reload();
					} catch (error) {
						show_error_message("Failed to store language preference. Make sure cookies / local storage is enabled in your browser settings.", error);
					}
				});
			}
		});
	}
	load_language(current_language);

	exports.localize = localize;
	exports.set_language = set_language;
	exports.get_language = get_language;
	exports.get_iso_language_name = get_iso_language_name;
	exports.get_language_endonym = get_language_endonym;
	exports.get_language_emoji = get_language_emoji;
	exports.available_languages = available_languages;

})(window);
