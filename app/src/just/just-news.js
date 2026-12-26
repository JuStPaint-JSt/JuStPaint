// @ts-check
/* global localize */
// Project News in the Just UI starts with a header (D-088): which version this is, what there is to
// say about updates, and a button that looks for one. Loaded with the first news window, its styles too.
import { latest_news_version } from "../functions.js";
import { check_for_updates, is_update_ready } from "../pwa.js";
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

async function make_news_header() {
	const [is_ready] = await Promise.all([is_update_ready(), load_styles()]);
	const status = el("p", "just-news-status");
	status.setAttribute("role", "status");
	/** @param {keyof typeof STATES} state */
	const say = (state) => {
		const [image, text] = STATES[state];
		header.classList.toggle("checking", state === "checking");
		status.replaceChildren(...(image ? [picture(image)] : []), localize(text));
		check.hidden = state === "ready"; // (nothing more to look for, and the text needs the place)
	};
	const check = button({
		label: "Check for updates",
		class_name: "just-accent-button",
		action: async () => {
			check.disabled = true;
			say("checking");
			const [result] = await Promise.all([check_for_updates(), new Promise((done) => { setTimeout(done, CHECKING_TIME); })]);
			say(result);
			check.disabled = false;
			if (document.activeElement === document.body) { // (a disabled button loses the focus)
				check.focus();
			}
		},
	});
	const header = el("div", "just-news-header", [
		picture("megaphone-color", "just-news-megaphone"),
		el("div", "just-news-words", [el("h1", "", [`JuStPaint ${latest_news_version}`]), status]),
		check,
	]);
	say(is_ready ? "ready" : "resting");
	return header;
}

export { make_news_header };
