// @ts-check
/* global $canvas_area, $status_position, $status_size, canvas_handles, magnification */
import { $G, E, get_canvas_padding, turn } from "./helpers.js";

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
		/** How far it is turned around its middle, clockwise (radians). */
		this.angle = 0;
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
			rotate: this.angle ? `${this.angle}rad` : "",
		});
		if (updateStatus) {
			$status_position.text(`${Math.round(this.x)},${Math.round(this.y)}`);
			const { width, height } = this.shown_size ?? this;
			$status_size.text(`${width}x${height}`);
		}
	}
	/** Where its corners are on the picture, clockwise from the first one; of another size than its own: from there too. */
	get_corners(width = this.width, height = this.height) {
		const { x, y, angle } = this;
		const corners = [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
		return angle ? corners.map((corner) => turn(corner, { x: x + this.width / 2, y: y + this.height / 2 }, angle)) : corners;
	}
	/** The upright box around it, in whole pixels. */
	get_area(width = this.width, height = this.height) {
		const corners = this.get_corners(width, height);
		const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
		const [x, y] = [Math.floor(Math.min(...xs)), Math.floor(Math.min(...ys))];
		return { x, y, width: Math.ceil(Math.max(...xs)) - x, height: Math.ceil(Math.max(...ys)) - y };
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

