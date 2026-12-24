// @ts-check
/* global $canvas, $left, $status_text, localize, return_to_tools, selected_tool, selected_tools */
import { $Component } from "./$Component.js";
// import { localize } from "./app-localization.js";
import { select_tool, select_tools } from "./functions.js";
import { $G, E, make_css_cursor } from "./helpers.js";
import { use_svg_sprites } from "./theme.js";

/**
 * @param {Tool[]} tools
 * @returns {JQuery<HTMLDivElement> & I$ToolBox & I$Component}
 */
function $ToolBox(tools) {
	const $tools = $(E("div")).addClass("tools");
	const $tool_options = $(E("div")).addClass("tool-options");

	let showing_tooltips = false;
	$tools.on("pointerleave", () => {
		showing_tooltips = false;
		$status_text.default();
	});

	const $buttons = $($.map(tools, (tool, i) => {
		const $b = $(E("div")).addClass("tool");
		$b.appendTo($tools);
		tool.$button = $b;

		$b.attr("title", tool.name);

		$(E("span")).addClass("tool-icon").css({
			display: "block",
			position: "absolute",
			left: 4,
			top: 4,
			width: 16,
			height: 16,
			"--icon-index": i.toString(),
		}).appendTo($b);

		$b.on("click", (e) => {
			if (e.shiftKey || e.ctrlKey) {
				select_tool(tool, true);
				return;
			}
			if (selected_tool === tool && tool.deselect) {
				select_tools(return_to_tools);
			} else {
				select_tool(tool);
			}
		});

		$b.on("pointerenter", () => {
			const show_tooltip = () => {
				showing_tooltips = true;
				$status_text.text(tool.description);
			};
			if (showing_tooltips) {
				show_tooltip();
			} else {
				const tid = setTimeout(show_tooltip, 300);
				$b.one("pointerleave", () => {
					clearTimeout(tid);
				});
			}
		});

		return $b[0];
	}));

	const update_icons = () => {
		$tools.find(".tool-icon").toggleClass("use-svg", use_svg_sprites());
	};
	update_icons();
	$G.on("theme-load resize", update_icons);

	/**
	 * @typedef {Object} I$ToolBox
	 * @prop {() => void} update_selected_tool
	 */

	const $c = /** @type {JQuery<HTMLDivElement> & I$Component & I$ToolBox} **/ ($Component(
		localize("Tools"),
		"tools-component",
		"tall",
		$tools.add($tool_options)
	));
	$c.appendTo($left); // opposite ColorBox by default
	$c.update_selected_tool = () => {
		$buttons.removeClass("selected");
		selected_tools.forEach((selected_tool) => {
			selected_tool.$button?.addClass("selected"); // (the Just UI's own shapes have none, D-077)
		});
		$tool_options.children().detach();
		$tool_options.append(selected_tool.$options);
		$tool_options.children().trigger("update");
		$canvas.css({
			cursor: make_css_cursor(...selected_tool.cursor),
		});
	};
	$c.update_selected_tool();

	return $c;
}

export { $ToolBox };

