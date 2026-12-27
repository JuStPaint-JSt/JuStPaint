// @ts-check
/* global show_font_box:writable */
/* global $canvas_area, $status_position, $status_size, magnification, main_canvas, selected_colors, text_tool_font, textbox, tool_transparent_mode */
import { $FontBox } from "./$FontBox.js";
import { Handles } from "./Handles.js";
import { OnCanvasObject } from "./OnCanvasObject.js";
import { get_color_slots } from "./color-slots.js";
import { meld_textbox_into_canvas, update_helper_layer } from "./functions.js";
import { $G, E, get_rgba_from_color, make_canvas, make_css_cursor, to_canvas_coords, turn } from "./helpers.js";

/**
 * A UI family's own text options bar (D-044: the Just UI's text bar), shown
 * instead of the Win98 Fonts window while a text box exists; it may bring an
 * editor of its own too (null: not loaded yet).
 * @typedef {object} TextBarHook
 * @property {(textbox: Pick<OnCanvasTextBox, "$el" | "$editor" | "angle" | "turn_to">) => void} show
 * @property {() => void} hide
 * @property {() => { text: string | CanvasPattern, background: string | CanvasPattern | null }} colors
 * @property {(text: string, runs?: TextRun[]) => TextEditor | null} make_editor
 */
/** @type {TextBarHook | null} */
let text_bar_hook = null;

/**
 * Where a turned box stands. WHY not between any two pixels: fractions that add up exactly tell
 * draw_on() that a box moved by whole pixels looks the same.
 * @param {number} px
 */
const snap = (px) => Math.round(px * 64) / 64;
/** (Halves to the even side: a box turned to and fro would wander off.) @param {number} px */
const to_whole = (px) => (Math.abs(px % 1) === 0.5 ? 2 * Math.round(px / 2) : Math.round(px));

const serializer = new XMLSerializer();
/** For the SVG that is drawn: as XML, in the form a data: URL takes. @param {Node} node */
const to_markup = (node) => encodeURIComponent(serializer.serializeToString(node));

/**
 * Upstream's editor, the only one in the Win98 UI: one style for the whole box.
 * @param {string} text
 * @returns {TextEditor}
 */
function make_textarea(text) {
	const element = E("textarea");
	element.value = text;
	return {
		element,
		get text() {
			return element.value;
		},
		get_css(font) {
			// D-044: the Just text bar adds strikethrough; the Win98 family draws
			// as upstream.
			const decorations = [font.underline && "underline", text_bar_hook && font.strikethrough && "line-through"].filter(Boolean);
			return {
				fontFamily: font.family,
				fontSize: `${font.size}pt`,
				fontWeight: font.bold ? "bold" : "normal",
				fontStyle: font.italic ? "italic" : "normal",
				textDecoration: decorations.join(" ") || "none",
				lineHeight: `${font.size * font.line_scale}px`,
				minWidth: "3em",
			};
		},
		// (Without what an SVG cannot hold: nothing of the text would be drawn.)
		get_content: () => to_markup(document.createTextNode(element.value.replace(/[^\t\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, ""))),
	};
}

/**
 * The Win98 Fonts window: created once, hidden instead of closed.
 * @returns {OSGUI$Window}
 */
function get_font_box() {
	if (OnCanvasTextBox.$fontbox && OnCanvasTextBox.$fontbox.closed) {
		// This might never happen anymore given the "close" event handler that hides instead of closing the font box.
		OnCanvasTextBox.$fontbox = null;
	}
	if (!OnCanvasTextBox.$fontbox) {
		const $fb = OnCanvasTextBox.$fontbox = $FontBox();
		$fb.on("close", (e) => {
			// Allow reopening the font box (without reinitializing it), via View > Text Toolbar.
			e.preventDefault();
			$fb.hide();
			show_font_box = false;
		});
	}
	return OnCanvasTextBox.$fontbox;
}

/**
 * Called by a UI family as it turns on (its bar) or off (null). An open
 * text box moves to the new family's options at once; the family's own styles
 * mean nothing to the Win98 UI, so there it goes on the picture, as it looks (D-045).
 * @param {TextBarHook | null} hook
 */
function set_text_bar_hook(hook) {
	if (hook === text_bar_hook) {
		return;
	}
	if (textbox && !hook) {
		meld_textbox_into_canvas();
	}
	text_bar_hook?.hide();
	text_bar_hook = hook;
	if (textbox) {
		OnCanvasTextBox.$fontbox?.hide();
		textbox.renew_editor();
		hook.show(textbox);
	}
}

class OnCanvasTextBox extends OnCanvasObject {
	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} width
	 * @param {number} height
	 * @param {string=} starting_text
	 * @param {TextRun[]=} starting_runs the same text with its styles
	 * @param {number=} angle see OnCanvasObject
	 */
	constructor(x, y, width, height, starting_text = "", starting_runs, angle = 0) {
		super(x, y, width, height, true);
		this.angle = angle;

		this.$el.addClass("textbox");
		/** @type {TextEditor} */
		this.editor = null;
		/** What is typed in. */
		this.$editor = $();
		/** The same in the SVG that is drawn on the canvas, without the text. @type {HTMLElement} */
		let copy;

		/** @param {TextEditor} editor in place of the one before, if any */
		const use_editor = (editor) => {
			const $old = this.$editor;
			this.editor?.destroy?.();
			this.editor = editor;
			this.$editor = $(editor.element).addClass("textbox-editor");
			// inline styles so that they'll be serialized for the SVG
			this.$editor.css({
				position: "absolute",
				left: "0",
				top: "0",
				right: "0",
				bottom: "0",
				padding: "0",
				margin: "0",
				border: "0",
				resize: "none",
				overflow: "hidden",
			});
			copy = /** @type {HTMLElement} */ (editor.element.cloneNode(false));
			copy.removeAttribute("contenteditable");
			this.$editor.on("input", () => { update(); });
			this.$editor.on("scroll", keep_unscrolled);
			$old[0]?.replaceWith(editor.element);
		};
		/** The editor scrolls to the caret; the drawn copy does not. */
		const keep_unscrolled = () => {
			requestAnimationFrame(() => {
				this.$editor[0].scrollTop = 0;
			});
		};
		/** A UI family's editor has loaded, or the family has changed: its editor, the same text. */
		this.renew_editor = () => {
			const focused = document.activeElement === this.$editor[0];
			const { text, runs } = this.editor;
			use_editor(text_bar_hook?.make_editor(text, runs) ?? make_textarea(text));
			this.position();
			if (focused) {
				this.$editor[0].focus({ preventScroll: true });
			}
			update();
		};

		use_editor(text_bar_hook?.make_editor(starting_text, starting_runs) ?? make_textarea(starting_text));

		// WHY not all of the box: 8 giant letters took 810 MB, and nothing beside the picture shows (D-085).
		/** The part of the box over the picture, as draw_on() last drew it. */
		this.canvas = make_canvas(1, 1);
		/** Which part of the box that is, and how it was turned; null: it has to be drawn anew. @type {Rect & { angle: number } | null} */
		this.drawn_part = null;
		/** The text as it was last loaded, for the canvas. @type {HTMLImageElement | null} */
		this.image = null;
		/** Not loaded yet. @type {HTMLImageElement | null} */
		this.loading_image = null;
		/** Changed again since. @type {HTMLImageElement | null} */
		this.next_image = null;

		let placed = "";
		const update_size = () => {
			this.place();
			const place = `${this.x},${this.y},${this.width},${this.height}`;
			if (place !== placed) { // (else the picture is drawn once, when the text has loaded)
				placed = place;
				update_helper_layer();
			}
			this.$el.triggerHandler("update"); // update handles
			this.$editor.add(copy).css({
				width: this.width,
				height: this.height,
			});
		};

		/** (Set in the Win98 Fonts window; the Just UI has no switch for it.) */
		const is_vertical = () => text_tool_font.vertical && !text_bar_hook;
		const auto_size = () => {
			// Auto-expand, and apply minimum size. ("rows" is for a textarea.)
			const [element] = this.$editor;
			if (is_vertical()) {
				const old_width = this.width;
				element.style.width = "";
				element.style.minWidth = "0px";
				element.style.right = ""; // needed for when magnified
				element.setAttribute("rows", "1");
				this.width = Math.max(element.scrollWidth, this.width);
				element.removeAttribute("rows");
				this.height = element.scrollHeight;
				element.style.right = "0"; // doesn't seem to be needed?
				// Expand to the left when typing, since text flows right to left.
				// TODO: for Mongolian, use vertical-lr and disable this x adjustment
				this.x += old_width - this.width;
			} else {
				const [corner] = this.get_corners();
				element.style.height = "";
				element.style.minHeight = "0px";
				element.style.bottom = ""; // needed for when magnified
				element.setAttribute("rows", "1");
				this.height = Math.max(element.scrollHeight, this.height);
				element.removeAttribute("rows");
				this.width = element.scrollWidth;
				element.style.bottom = "0"; // doesn't seem to be needed?
				if (this.angle) {
					// It turns around its middle, and that has moved: the first line stays (D-087).
					const middle = turn({ x: corner.x + this.width / 2, y: corner.y + this.height / 2 }, corner, this.angle);
					this.place_at(middle.x - this.width / 2, middle.y - this.height / 2);
				}
			}
			// always needs to update at least this.$editor, since style.height is reset above
			update_size();
		};

		const update = () => {
			keep_unscrolled();

			const font = text_tool_font;
			const get_solid_color = (swatch) => `rgba(${get_rgba_from_color(swatch).join(", ")}`;
			// D-044, D-045: the Just UI has its own Background fill, and adds
			// alignment; the Win98 family draws as upstream.
			const { main, other } = get_color_slots();
			const { text, background } = text_bar_hook?.colors() ??
				{ text: selected_colors[main], background: tool_transparent_mode ? null : selected_colors[other] };
			font.color = get_solid_color(text);
			font.background = background ? get_solid_color(background) : "transparent";
			this.$editor.add(copy).css({
				width: this.width,
				height: this.height,
				textAlign: text_bar_hook ? font.align : "",
				writingMode: is_vertical() ? "vertical-rl" : "",
				color: font.color,
				background: font.background,
				...this.editor.get_css(font),
			});

			// Must be after font is updated, since the minimum size depends on the font size.
			auto_size();

			// WHY one at a time (D-085): somebody types faster than a slow computer draws. What comes while an
			// image loads goes into the next one, all together.
			this.next_image ??= new Image();
			if (!this.loading_image) {
				this.load_next_image();
			}
		};
		this.load_next_image = () => {
			const image = this.loading_image = this.next_image;
			this.next_image = null;
			if (!image) {
				return;
			}
			const loaded = () => {
				if (this.loading_image === image) { // (not after destroy())
					this.load_next_image();
				}
			};
			image.addEventListener("load", () => {
				this.image = image;
				this.drawn_part = null;
				loaded();
				update_helper_layer(); // @TODO: under-grid specific helper layer?
			});
			image.addEventListener("error", (event) => {
				window.console?.log("Failed to load image", event);
				loaded();
			});
			const size = `width="${this.width}" height="${this.height}"`;
			const [start, end] = to_markup(copy).split(/(?=%3C%2F)/); // ("</")
			image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${size}><foreignObject ${size}>`)}${start
			}${this.editor.get_content()}${end}${encodeURIComponent("</foreignObject></svg>")}`;
		};

		$G.on("option-changed", this._on_option_changed = update);

		this.$el.css({
			cursor: make_css_cursor("move", [8, 8], "move"),
			touchAction: "none",
		});
		this.position();

		this.$el.append(this.$editor);
		this.$editor[0].focus();
		this.handles = new Handles({
			$handles_container: this.$el,
			outset: 2,
			thick: true,
			get_rect: () => ({ x: this.x, y: this.y, width: this.width, height: this.height }),
			get_angle: () => this.angle,
			set_rect: ({ x, y, width, height }) => {
				this.width = width;
				this.height = height;
				this.place_at(x, y);
				this.position();
				update();
				// clear canvas to avoid an occasional flash of the old canvas (with old size) in the new position
				// (trade it off for a flash of the background behind the textbox)
				this.image = null;
				this.drawn_part = null;
			},
			constrain_rect: ({ x, y, width, height }, x_axis, y_axis) => {
				// remember dimensions
				const old_x = this.x;
				const old_y = this.y;
				const old_width = this.width;
				const old_height = this.height;
				const { angle } = this;

				// apply prospective new dimensions (as if it was not turned: Handles turns the result)
				this.angle = 0;
				this.x = x;
				this.y = y;
				this.width = width;
				this.height = height;
				update_size();

				// apply constraints
				auto_size();

				// The side across from the handle stays. (Not from this.x: of a turned box that one has fractions.)
				if (x_axis === -1) {
					x = old_x + old_width - this.width;
				}
				if (y_axis === -1) {
					y = old_y + old_height - this.height;
				}

				// remember constrained dimensions
				width = this.width;
				height = this.height;

				// reset
				this.x = old_x;
				this.y = old_y;
				this.width = old_width;
				this.height = old_height;
				this.angle = angle;
				update_size();

				return { x, y, width, height };
			},
		});
		// WHY: after a press on the border or a handle one types on. The focus may be in a field of the text
		// bar, and what was typed next went to the tools' keys: "b" picked Fill and ended the text.
		this.$el.on("pointerdown", (e) => {
			if (!this.$editor[0].contains(e.target)) {
				$G.one("pointerup", () => {
					if (this.$editor[0].isConnected) {
						this.$editor[0].focus({ preventScroll: true });
					}
				});
			}
		});
		let mox, moy; // mouse offset
		const pointermove = (e) => {
			const m = to_canvas_coords(e);
			this.x = Math.max(Math.min(m.x - mox, main_canvas.width), -this.width);
			this.y = Math.max(Math.min(m.y - moy, main_canvas.height), -this.height);
			this.position();
		};
		this.$el.on("pointerdown", (e) => {
			if (e.target !== this.$el[0]) { // (the text, or a handle)
				return;
			}
			e.preventDefault();
			const m = to_canvas_coords(e);
			mox = m.x - this.x;
			moy = m.y - this.y;
			this.dragging = true;
			update_helper_layer(); // for thumbnail, which draws textbox outline if it's not being dragged
			$G.on("pointermove", pointermove);
			$G.one("pointerup", () => {
				$G.off("pointermove", pointermove);
				this.dragging = false;
				update_helper_layer(); // for thumbnail, which draws textbox outline if it's not being dragged
			});
		});
		$status_position.text("");
		$status_size.text("");
		$canvas_area.trigger("resize"); // could use "update" event instead if this is just to hide the main canvas handles

		let displace_font_box = () => { };
		if (text_bar_hook) {
			text_bar_hook.show(this);
		} else {
			const $fb = get_font_box();
			$fb.toggle(show_font_box);
			displace_font_box = () => {
				// move the font box out of the way if it's overlapping the OnCanvasTextBox
				const fb_rect = $fb[0].getBoundingClientRect();
				const tb_rect = this.$el[0].getBoundingClientRect();
				if (
					// the fontbox overlaps textbox
					fb_rect.left <= tb_rect.right &&
					tb_rect.left <= fb_rect.right &&
					fb_rect.top <= tb_rect.bottom &&
					tb_rect.top <= fb_rect.bottom
				) {
					// move the font box out of the way
					$fb.css({
						top: this.$el.position().top - $fb.height(),
					});
				}
				$fb.applyBounds();
			};
		}

		// must be after textbox is in the DOM
		update();

		displace_font_box();

		// In case a software keyboard opens, like Optikey for eye gaze / head tracking users,
		// or perhaps a handwriting input for pen tablet users, or *partially* for mobile browsers.
		// Mobile browsers generally scroll the view for a textbox well enough, but
		// don't include the custom behavior of moving the font box out of the way.
		$(window).on("resize", this._on_window_resize = (event) => {
			// WHY only a real one in the Just UI: the engine triggers "resize" for
			// zooms too, and the zoom keeps the point under the cursor (D-037),
			// not the text box in view.
			if (text_bar_hook && !event.originalEvent) {
				return;
			}
			this.$editor[0].scrollIntoView({ block: "nearest", inline: "nearest" });
			displace_font_box();
		});
	}
	place() {
		super.position(true);
		// The text is laid out in picture pixels: a zoom only scales it (D-053;
		// it was rendered anew in every frame of an animated zoom).
		this.$editor.css({
			transform: `scale(${magnification})`,
			transformOrigin: "left top",
		});
	}
	position() {
		this.place();
		update_helper_layer(); // @TODO: under-grid specific helper layer?
	}
	/**
	 * Upright or turned by a right angle its edges are on whole pixels: between two they would be blurred.
	 * @param {number} x
	 * @param {number} y
	 */
	place_at(x, y) {
		Object.assign(this, { x, y });
		if (Math.abs(Math.sin(2 * this.angle)) < 1e-9) {
			const [corner] = this.get_corners();
			const [left, top] = [snap(corner.x), snap(corner.y)];
			x += to_whole(left) - left;
			y += to_whole(top) - top;
		}
		Object.assign(this, { x: snap(x), y: snap(y) });
	}
	/** @param {number} angle radians, clockwise */
	turn_to(angle) {
		this.angle = angle;
		this.place_at(this.x, this.y);
		this.position();
		this.$el.triggerHandler("update"); // (the handles' cursors)
	}
	/** While it loads: the last letters are not on the canvas yet, see meld_textbox_into_canvas(). */
	get late_image() {
		return this.next_image ?? this.loading_image;
	}
	/**
	 * Draws all of the text, turned as the box is.
	 * @param {CanvasRenderingContext2D} ctx
	 * @param {HTMLImageElement} image
	 */
	draw_text(ctx, image) {
		const { x, y, width, height } = this;
		ctx.save();
		ctx.translate(x + width / 2, y + height / 2);
		ctx.rotate(this.angle);
		ctx.drawImage(image, -width / 2, -height / 2);
		ctx.restore();
	}
	/** @param {CanvasRenderingContext2D} ctx */
	draw_on(ctx) {
		const { image, angle, canvas } = this;
		if (!image) {
			return;
		}
		const area = this.get_area(image.width, image.height);
		const x = Math.max(0, area.x);
		const y = Math.max(0, area.y);
		const width = Math.min(area.x + area.width, main_canvas.width) - x;
		const height = Math.min(area.y + area.height, main_canvas.height) - y;
		if (width <= 0 || height <= 0) {
			return;
		}
		const part = this.drawn_part;
		const [left, top] = [x - this.x, y - this.y];
		if (part?.x !== left || part.y !== top || part.width !== width || part.height !== height || part.angle !== angle) {
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
			} else {
				canvas.ctx.clearRect(0, 0, width, height);
			}
			canvas.ctx.save();
			canvas.ctx.translate(-x, -y);
			this.draw_text(canvas.ctx, image);
			canvas.ctx.restore();
			this.drawn_part = { x: left, y: top, width, height, angle };
		}
		ctx.drawImage(canvas, x, y);
	}
	destroy() {
		super.destroy();
		if (this.next_image) {
			this.load_next_image(); // (somebody may wait for it: meld_textbox_into_canvas())
		}
		this.handles.destroy();
		// Don't want to call close() anymore since the "close" event is handled to toggle `show_font_box` now,
		// and we don't want to toggle the preference when destroying the textbox.
		// The window is essentially a lazy-loaded singleton, hidden instead of closed.
		OnCanvasTextBox.$fontbox?.hide();
		text_bar_hook?.hide();
		$G.off("option-changed", this._on_option_changed);
		this.editor.destroy?.();
		$(window).off("resize", this._on_window_resize);
		update_helper_layer(); // @TODO: under-grid specific helper layer?
	}
}

/**
 * @static
 * @type {OSGUI$Window | null}
 * @memberof OnCanvasTextBox
 */
OnCanvasTextBox.$fontbox = null;

export { OnCanvasTextBox, set_text_bar_hook, to_markup };

