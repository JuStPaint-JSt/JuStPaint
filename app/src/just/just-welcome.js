// @ts-check
/* global localize */
// The first time in Just: a welcome window, and a tour for who wants it (D-076). Every page is
// one thing, shown by a small moving picture made of our own icons and shapes: no videos, no
// pictures to download. Loaded only when it is shown, its styles too.
import { button, el, icon, leave, load_styles, make_unsaved_card, svg_el } from "./just-ui.js";

/** Under the first page. */
const LINKS = [
	["Donate", "https://github.com/sponsors/WszystkoiNic"], // (D-103)
	["GitHub", "https://github.com/JuStPaint-JSt/JuStPaint"],
	["Privacy Policy", "PRIVACY.txt"],
];

/**
 * @param {string} label
 * @param {string} href
 */
function make_link(label, href) {
	const link = el("a", "", [localize(label)]);
	link.href = href;
	link.target = "_blank";
	link.rel = "noopener noreferrer";
	return link;
}

/** A start with the browser running, and with none running, on one computer (docs/MEASURE.md, 3.19; Intel i5-8250U, 2026-12-28). */
const START_MS = { "JuStPaint": [92, 487], "JS Paint 1.1.0": [308, 898] };

/**
 * Bars that shoot out from the left, each as long and as slow as its number.
 * @param {Record<string, number[]>} values a second number makes the bar longer, in a lighter color
 * @param {(value: number) => string} format
 */
function make_bars(values, format) {
	const most = Math.max(...Object.values(values).flat());
	return el("div", "just-welcome-bars", Object.entries(values).flatMap(([name, numbers], i) => [
		el("span", "", [localize(name)]),
		el("div", "just-welcome-track", numbers.map((value, part) => {
			const bar = el("div", `just-welcome-bar${i ? "" : " ours"}${part ? " more" : ""}`);
			bar.style.setProperty("--share", String(value / most));
			return bar;
		}).reverse()),
		el("span", "just-welcome-value", numbers.map((value, part) => el("span", part ? "more" : "", [format(value)]))),
	]));
}

const COLORS = ["#e81224", "#f7630c", "#ffb900", "#16c60c", "#0078d7", "#886ce4", "#e3008c"];

/** What moves on each page, and what it says. */
const PAGES = [
	{
		title: "JuStPaint",
		text: "The definitive Paint experience - 100% FOSS, Optimized, No Spyware. Just Paint!",
		make: () => {
			const logo = el("img", "just-welcome-logo");
			logo.src = "images/icons/512x512.png";
			logo.alt = "";
			return [logo];
		},
		more: (/** @type {() => void} */ close) => [
			button({ label: "Just Paint!", class_name: "just-accent-button just-welcome-go", action: close }),
			el("p", "just-welcome-note", [localize("Time to start, on the same computer (lighter: when the browser has to start first):")]),
			make_bars(START_MS, (value) => `${value} ms`),
			el("div", "just-welcome-links", LINKS.map(([label, href]) => make_link(label, href))),
		],
	},
	{
		title: "Your colors stay",
		text: "The colors you make in Edit colors are still there after you close the app.",
		make: () => [el("div", "just-welcome-colors", COLORS.map((color, i) => {
			const swatch = el("div");
			swatch.style.cssText = `--color: ${color}; --i: ${i}`;
			return swatch;
		}))],
	},
	{
		title: "A Magnifier that gets there",
		text: "From 100 % to 200 % in 4 clicks. The right button zooms out, and Ctrl+wheel zooms at the pointer.",
		make: () => [el("div", "just-welcome-zoom", [
			el("div", "just-welcome-house", [svg_el("svg", { viewBox: "0 0 120 90" }, [
				svg_el("path", { d: "M0 70h120v20H0z", fill: "#69b96c" }),
				svg_el("path", { d: "M35 40h50v40H35z", fill: "#ffc98a" }),
				svg_el("path", { d: "M28 42l32-26 32 26z", fill: "#c0392b" }),
				svg_el("path", { d: "M54 58h12v22H54z", fill: "#a04a2a" }),
				svg_el("circle", { cx: "102", cy: "16", r: "9", fill: "#ffd43b" }),
			])]),
			icon("magnifier"),
		])],
	},
	{
		title: "Soft brushes, and Opacity",
		text: "Strokes have the soft edges of today's Paint, and a slider makes them as see-through as you like.",
		make: () => [svg_el("svg", { "class": "just-welcome-strokes", viewBox: "0 0 400 160" }, [
			["#0078d7", "M40 110C110 20 170 150 240 70S340 60 360 90", "1"],
			["#e3008c", "M50 60C120 130 200 10 270 90S340 130 365 50", "0.5"],
		].map(([color, d, opacity]) => svg_el("path", { d, opacity, "stroke": color, "pathLength": "1" })))],
	},
	{
		title: "Shapes you can still change",
		text: "A new shape keeps its handles until you click elsewhere: move it, stretch it, change its colors and its line.",
		make: () => [el("div", "just-welcome-shape", [
			svg_el("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none" }, [
				svg_el("path", {
					"d": "M50 0 62 38 100 39 70 62 81 100 50 78 19 100 30 62 0 39 38 38z",
					"fill": "#ffd43b",
					"stroke": "#f08c00",
					"stroke-width": "3",
					"stroke-linejoin": "round",
					"vector-effect": "non-scaling-stroke",
				}),
			]),
			...["0% 0%", "50% 0%", "100% 0%", "0% 50%", "100% 50%", "0% 100%", "50% 100%", "100% 100%"].map((at) => {
				const handle = el("i");
				[handle.style.left, handle.style.top] = at.split(" ");
				return handle;
			}),
		])],
	},
	{
		title: "Undo without limit",
		text: "Undo takes back every step, and Edit > History goes to any of them - also to those you left behind.",
		make: () => [svg_el("svg", { "class": "just-welcome-history", viewBox: "0 0 400 160" }, [
			svg_el("path", { "class": "left", d: "M130 80C160 80 150 40 180 40H260" }),
			svg_el("path", { d: "M50 80H350" }),
			...[[180, 40], [220, 40], [260, 40]].map(([x, y]) => svg_el("circle", { "class": "left", cx: String(x), cy: String(y), r: "6" })),
			...[50, 90, 130, 290, 350].map((x) => svg_el("circle", { cx: String(x), cy: "80", r: "7" })),
			svg_el("circle", { "class": "now", cx: "50", cy: "80", r: "12" }),
		])],
	},
	{
		title: "Closed without saving?",
		text: "Your drawing is still here: the next start asks whether to open it.",
		make: () => [el("div", "just-welcome-again", [
			icon("recent"),
			svg_el("svg", { viewBox: "0 0 220 150" }, [
				svg_el("rect", { "class": "window", x: "1", y: "1", width: "218", height: "148", rx: "8" }),
				svg_el("path", { "class": "close", d: "M200 10l8 8m0-8l-8 8" }),
				svg_el("path", { "class": "paper", d: "M14 28h192v108H14z" }),
				svg_el("path", { d: "M34 112C60 40 88 130 112 82S160 52 186 60", stroke: "#0078d7" }),
				svg_el("path", { d: "M52 52a10 10 0 1 0 .1 0z", stroke: "#f7630c" }),
			]),
		])],
		more: () => [make_unsaved_card().card],
	},
	{
		title: "Tiny, and yours",
		text: "About 2 MB, offline, updates itself. No account, no telemetry: the browser itself blocks every other connection.",
		make: () => [make_bars({ "JuStPaint": [2], "JS Paint (desktop)": [84], "Windows 11 Paint": [436] }, (value) => `${value} MB`)],
	},
	{
		title: "Why I made this",
		text: "Everybody knows Paint. It should be there for everybody, on every system: free, light and open, with no store, no AI and no sign-in button.",
		make: () => [el("div", "just-welcome-thanks", [icon("brush"), el("p", "", [localize("Thank you, Isaiah Odhner, for JS Paint. Without it there would be no JuStPaint.")])])],
	},
];

/** @param {string[]} [notice] what has to be said on the first page (pwa.js: GitHub Pages) */
async function show_welcome(notice = []) {
	let page = 0;
	const picture = el("div", "just-welcome-picture");
	const words = el("div", "just-welcome-words");
	const dots = el("div", "just-welcome-dots", PAGES.map(() => el("i")));
	const leave_now = () => { dialog.close(); };
	const close = button({ label: "Just Paint!", class_name: "just-standard", action: leave_now });
	/** On the first page, in the place of the button above. */
	const made_by = el("div", "just-welcome-made-by", [`${localize("Made by")} `, make_link("WiN", "https://github.com/WszystkoiNic")]);
	const back = button({ icon: "back", tooltip: "Back", class_name: "just-welcome-back", action: () => { show(page - 1); } });
	const next = button({ label: "Next",
		class_name: "just-accent-button",
		action: () => {
			if (page === PAGES.length - 1) {
				dialog.close();
			} else {
				show(page + 1);
			}
		} });
	const dialog = el("dialog", "jspaint-just just-dialog just-welcome", [
		picture, back, words, el("div", "just-dialog-footer", [made_by, close, dots, next]),
	]);
	/** @param {number} to */
	const show = (to) => {
		dialog.classList.toggle("back", to < page);
		dialog.classList.toggle("first", to === 0);
		page = to;
		const { title, text, make, more } = PAGES[page];
		// (New elements each time: their animations start again.)
		picture.replaceChildren(el("div", "just-welcome-scene", make()));
		const heading = el("h2", "just-dialog-title", [localize(title)]);
		words.replaceChildren(el("div", "just-welcome-page", [heading, el("p", "", [localize(text)]), ...(more?.(leave_now) ?? []), ...(page === 0 ? notice.map((text) => el("p", "just-welcome-notice", [text])) : [])]));
		dialog.setAttribute("aria-label", localize(title));
		[...dots.children].forEach((dot, i) => { dot.classList.toggle("now", i === page); });
		back.hidden = page === 0;
		made_by.hidden = page > 0;
		close.style.display = page === 0 ? "none" : "";
		close.hidden = page === PAGES.length - 1;
		// (One blue button on a page: on the first one that is "Just Paint!".)
		next.classList.toggle("just-accent-button", page > 0);
		next.classList.toggle("just-standard", page === 0);
		if (back.hidden && document.activeElement === back) {
			next.focus();
		}
		next.querySelector("span").textContent = localize(page === PAGES.length - 1 ? "Just Paint!" : page === 0 ? "Take the tour" : "Next");
	};
	dialog.addEventListener("keydown", (event) => { event.stopPropagation(); });
	/** (Not one that began inside, e.g. selecting the text.) */
	let pressed_beside = false;
	dialog.addEventListener("pointerdown", (event) => { pressed_beside = event.target === dialog; });
	dialog.addEventListener("click", (event) => {
		if (event.target === dialog && pressed_beside) {
			dialog.close();
		}
	});
	dialog.addEventListener("close", () => {
		leave(dialog, () => {
			dialog.remove();
			css.remove();
		});
	});
	const css = await load_styles("styles/themes/just-welcome.css");
	document.body.append(dialog);
	show(0);
	dialog.showModal();
	/** @type {HTMLElement} */ (words.querySelector(".just-welcome-go")).focus();
}

export { show_welcome };
