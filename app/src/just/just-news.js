// @ts-check
/* global localize */
// Project News in the Just UI is the What's new of Windows 11 Paint (D-099): the versions on the left, on the
// right the chosen one with a picture. Under the list which version this is, what there is to say about
// updates, and a button that looks for one (D-088). Loaded with the first news window, its styles too.
import { latest_news_version } from "../functions.js";
import { check_for_updates, get_update_state } from "../pwa.js";
import { button, el } from "./just-ui.js";

/** What it says, and the small picture before it (images/just/). */
const STATES = {
	resting: ["", "New versions install by themselves and start the next time you open the app."],
	checking: ["update-color", "Checking..."],
	current: ["checkmark-color", "You have the latest version."],
	ready: ["update-color", "A new version is ready. It starts when you close all JuStPaint windows and open the app again."],
	failed: ["", "Could not check. Are you online?"],
	unavailable: ["", "This copy does not update itself: the browser has not stored it."],
};
/** The answer can come at once: this long one sees that it is looking (ms). */
const CHECKING_TIME = 700;

/** @param {string} name @param {string} [class_name] */
function picture(name, class_name = "") {
	const image = el("img", class_name);
	image.src = `images/just/${name}.svg`;
	image.alt = "";
	return image;
}

/** @type {Promise<unknown> | null} */
let styles = null;
const load_styles = () => {
	styles ??= new Promise((done) => {
		const css = el("link");
		css.rel = "stylesheet";
		css.href = "styles/themes/just-news.css";
		css.onload = css.onerror = done;
		document.head.append(css);
	});
	return styles;
};

/**
 * The list of the versions; the chosen one is shown, the others are not (just-news.css).
 * @param {HTMLElement} news
 */
function make_versions(news) {
	const entries = /** @type {HTMLElement[]} */ ([...news.querySelectorAll(".news-entry")]);
	entries.forEach((entry) => { entry.classList.remove("just-news-shown", "just-news-gone"); }); // (of the last window)
	/** @param {HTMLElement} entry */
	const show = (entry) => {
		const before = /** @type {HTMLElement | null} */ (news.querySelector(".just-news-shown"));
		if (!entry.querySelector(".just-news-picture")) {
			// (Only now: a start, and whoever does not look, loads none.)
			const image = el("img", "just-news-picture");
			image.src = `images/news/${entry.dataset.version}.webp`;
			image.alt = "";
			entry.prepend(image);
		}
		entry.scrollTop = 0;
		if (before === entry) {
			return;
		}
		news.querySelector(".just-news-gone")?.classList.remove("just-news-gone");
		news.style.setProperty("--just-news-way", String(before ? Math.sign(entries.indexOf(entry) - entries.indexOf(before)) : 0));
		entry.classList.add("just-news-shown");
		if (before) {
			// As in Paint the cards slide sideways: the old one leaves as the new one comes.
			before.classList.replace("just-news-shown", "just-news-gone");
			Promise.allSettled(before.getAnimations().map(({ finished }) => finished)).then(() => {
				if (news.querySelector(".just-news-shown") !== before) {
					before.classList.remove("just-news-gone");
				}
			});
		}
	};
	const list = el("div", "just-news-versions", entries.map((entry, i) => {
		// "Version 3.0.0 - Layer by Layer"
		const [, version, name] = entry.querySelector("h1").textContent.match(/([\d.]+)(?: - (.*))?$/);
		const title = el("div", "just-news-version", [name ? `${version} - ${name}` : version]);
		title.lang = "en"; // (as all of the news: D-068)
		const choice = el("input");
		choice.type = "radio";
		choice.name = "just-news-version";
		choice.checked = i === 0;
		choice.addEventListener("change", () => {
			show(entry);
			choice.parentElement.scrollIntoView({ block: "nearest", inline: "center" }); // (on a phone they are a row)
		});
		return el("label", "", [choice, el("div", "", [title, el("div", "just-news-date", [entry.querySelector("time").textContent])])]);
	}));
	list.setAttribute("role", "radiogroup");
	list.setAttribute("aria-label", localize("What's new"));
	show(entries[0]);
	return list;
}

/** What there is to say about updates. @param {keyof typeof STATES} state */
function make_update_box(state) {
	const status = el("p", "just-news-status");
	status.setAttribute("role", "status");
	/** @param {keyof typeof STATES} state */
	const say = (state) => {
		const [image, text] = STATES[state];
		box.classList.toggle("checking", state === "checking");
		status.replaceChildren(...(image ? [picture(image)] : []), localize(text));
		// WHY not `disabled`: that takes the focus out of the window, and the keys would go to the picture (D-039).
		check.setAttribute("aria-disabled", String(state === "checking"));
		if (state === "ready") { // (nothing more to look for, and the text needs the place)
			if (check.contains(document.activeElement)) {
				/** @type {HTMLElement} */ (box.parentElement.querySelector("input:checked")).focus();
			}
			check.hidden = true;
		}
	};
	const check = button({
		label: "Check for updates",
		class_name: "just-accent-button",
		action: async () => {
			if (box.classList.contains("checking")) {
				return;
			}
			say("checking");
			const [result] = await Promise.all([check_for_updates(), new Promise((done) => { setTimeout(done, CHECKING_TIME); })]);
			say(result);
		},
	});
	const box = el("div", "just-news-updates", [
		picture("megaphone-color", "just-news-megaphone"),
		el("div", "just-news-words", [el("h2", "", [`JuStPaint ${latest_news_version}`]), status]),
		check,
	]);
	say(state);
	return box;
}

/**
 * All of the window but the card.
 * @param {HTMLElement} news the versions' texts: from now on one of them is shown
 */
async function make_news_side(news) {
	const [state] = await Promise.all([get_update_state(), load_styles()]);
	return el("div", "just-news-side", [
		el("h1", "", [localize("What's new")]),
		make_versions(news),
		make_update_box(state),
	]);
}

export { make_news_side };
