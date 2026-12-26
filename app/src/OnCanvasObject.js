// @ts-check
/* global $canvas_area, $status_position, $status_size, canvas_handles, magnification */
import { $G, E, get_canvas_padding } from "./helpers.js";

class OnCanvasObject {
	/**
	 * @param {number} x
	 * @param {number} y
	 * @param {number} width
	 * @param {number} height
	 * @param {boolean} hideMainCanvasHandles
	 */
	constructor(x, y, width, height, hideMainCanvasHandles) {
		this.x = x;
		this.y = y;
		this.width = width;
		this.height = height;
		this.hideMainCanvasHandles = hideMainCanvasHandles;
		/** The size to tell the user, if it is not the box's. @type {{ width: number, height: number } | null} */
		this.shown_size = null;
		/** What draw_on() draws. @type {PixelCanvas | null} */
		this.canvas = null;
		this.$el = $(E("div")).addClass("on-canvas-object").appendTo($canvas_area);
		if (this.hideMainCanvasHandles) {
			canvas_handles.hide();
		}
		$G.on("resize theme-load", this._global_resize_handler = () => {
			this.position();
		});
	}
	position(updateStatus) {
		const { left: offset_left, top: offset_top } = get_canvas_padding();
		this.$el.css({
			position: "absolute",
			left: magnification * this.x + offset_left,
			top: magnification * this.y + offset_top,
			width: magnification * this.width,
			height: magnification * this.height,
		});
		if (updateStatus) {
			$status_position.text(`${this.x},${this.y}`);
			const { width, height } = this.shown_size ?? this;
			$status_size.text(`${width}x${height}`);
		}
	}
	/**
	 * Draws it where it is on the picture.
	 * @param {CanvasRenderingContext2D} ctx its origin is the picture's
	 */
	draw_on(ctx) {
		ctx.drawImage(this.canvas, this.x, this.y);
	}
	destroy() {
		this.$el.remove();
		if (this.hideMainCanvasHandles) {
			canvas_handles.show();
		}
		$G.off("resize theme-load", this._global_resize_handler);
	}
}

export { OnCanvasObject };

