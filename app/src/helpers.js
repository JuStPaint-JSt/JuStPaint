// @ts-check

/* global $canvas_area, AccessKeys, main_canvas */
/* eslint-disable @stylistic/space-unary-ops */

const TAU =
	//                //////|//////                //
	//            /////     |     /////            //
	//         ///         tau         ///         //
	//       ///     ...--> | <--...     ///       //  //
	//     ///     -'   one | turn  '-     ///     //  //
	//    //     .'         |         '.     //    //  //
	//   //     /           |           \     //   //  //
	//  //     |            | <-..       |     //  //  //
	//  //    |          .->|     \       |    //  //  //
	//  //    |         /   |      |      |    //  //  //
	- - - - - - - - Math.PI + Math.PI - - - - - 0;
//	//  //    |         \   |      |      |    //  //
//	//  //    |          '->|     /       |    //  //
//	//  //     |            | <-''       |     //  //
//	//   //     \           |           /     //   //
//	//    //     '.         |         .'     //    //
//	//     ///     -.       |       .-     ///     //
//	//       ///     '''----|----'''     ///       //
//	//         ///          |          ///         //
//	//           //////     |     /////            //
//	//                //////|//////          C/r;  //  /////////////

const $G = $(window);

/**
 * Wrapper for AccessKeys.toHTML that ensures whitespace isn't collapsed in cases like "Fox &Trot" or "Fo&x Trot" where the access key abuts a space.
 *
 * (Actually a simple `<span>` may be enough (since it's an inline element?), but `white-space: pre` is more explicit.)
 *
 * @param {string} label  text with an access key denoted by an ampersand (can escape with double ampersand)
 * @returns {string}  HTML for label with access key underlined
 */
function render_access_key(label) {
	return `<span style="white-space: pre">${AccessKeys.toHTML(label)}</span>`;
}

/**
 * @param {string} name  filename without extension
 * @param {[number, number]} coords  hotspot coordinates
 * @param {string} fallback  fallback cursor value
 * @returns {string}  CSS `cursor` value
 */
function make_css_cursor(name, coords, fallback) {
	return `url(images/cursors/${name}.png) ${coords.join(" ")}, ${fallback}`;
}

/**
 * @type {typeof document.createElement}
 */
const E = function E(t) {
	return document.createElement(t);
};

/**
 * @template {any[]} A
 * @param {(...args: A)=> void} func  function to debounce
 * @param {number} wait_ms  minimum milliseconds between invocations
 * @param {boolean=} immediate  trigger the function on the leading edge, instead of the trailing.
 * @returns {((...args: A)=> void) & {cancel: ()=> void}}  a function, that, as long as it continues to be invoked, will not be triggered.
 *   The function will be called after it stops being called for `wait_ms` milliseconds.
 *
 * @example
 * window.addEventListener("resize", debounce(() => {
 *  console.log(window.innerWidth);
 * }, 250));
 */
function debounce(func, wait_ms, immediate) {
	let timeout;
	const debounced_func = function () {
		// eslint-disable-next-line no-invalid-this
		const context = this;
		const args = arguments;

		const later = () => {
			timeout = null;
			if (!immediate) {
				func.apply(context, args);
			}
		};

		const callNow = immediate && !timeout;

		clearTimeout(timeout);

		timeout = setTimeout(later, wait_ms);

		if (callNow) {
			func.apply(context, args);
		}
	};
	debounced_func.cancel = () => {
		clearTimeout(timeout);
	};
	return debounced_func;
}

/**
 * @template {any[]} A - The type of the arguments to the function
 * @template {any} R - The return type of the function
 * @param {(...args: A) => R} func - The function to memoize.
 * @param {number} max_entries - The maximum number of entries to store in the cache.
 * @returns {((...args: A) => R) & { clear_memo_cache: () => void }} - The memoized function, with an extra `clear_memo_cache` method.
 */
function memoize_synchronous_function(func, max_entries) {
	const cache = {};
	const keys = [];
	const memoized_func = (...args) => {
		if (args.some((arg) => arg instanceof CanvasPattern)) {
			return func.apply(null, args);
		}
		const key = JSON.stringify(args);
		if (cache[key]) {
			return cache[key];
		} else {
			const val = func.apply(null, args);
			cache[key] = val;
			keys.push(key);
			if (keys.length > max_entries) {
				const oldest_key = keys.shift();
				delete cache[oldest_key];
			}
			return val;
		}
	};
	memoized_func.clear_memo_cache = () => {
		for (const key of keys) {
			delete cache[key];
		}
		keys.length = 0;
	};
	return memoized_func;
}

/** @type {PixelContext | undefined} */
let color_ctx;
/**
 * @param {string | CanvasPattern | CanvasGradient} color  CSS color value (or pattern/gradient, which will be sampled from a 1x1 canvas)
 * @returns {[number, number, number, number]}  [r, g, b, a] values ranging from 0 to 255
 * @example
 * const [r, g, b, a] = get_rgba_from_color("rgba(255, 0, 0, 0.5)");
 * console.log(r, g, b, a); // 255, 0, 0, 128
 */
const get_rgba_from_color = (color) => {
	color_ctx ??= make_canvas(1, 1).ctx;
	color_ctx.fillStyle = "#000"; // what an invalid color gives
	color_ctx.fillStyle = color;
	// WHY not a pixel read back: Brave's fingerprinting protection changes
	// those by a step or two, so fills, text and saved palettes got a color
	// a little off (D-035). The context gives a color back as "#rrggbb", or
	// "rgba(r, g, b, a)" when it is not opaque.
	const style = color_ctx.fillStyle;
	if (typeof style === "string") {
		if (style.startsWith("#")) {
			return [parseInt(style.slice(1, 3), 16), parseInt(style.slice(3, 5), 16), parseInt(style.slice(5, 7), 16), 255];
		}
		const [r, g, b, a] = (style.match(/^rgba\((.*)\)$/)?.[1] ?? "").split(",").map(Number);
		if (isFinite(a)) {
			return a ? [r, g, b, Math.round(a * 255)] : [0, 0, 0, 0];
		}
	}
	// A pattern, a gradient or another color space: its pixel.
	color_ctx.clearRect(0, 0, 1, 1);
	color_ctx.fillRect(0, 0, 1, 1);
	return /** @type {[number, number, number, number]} */ (Array.from(color_ctx.getImageData(0, 0, 1, 1).data));
};

/**
 * @overload
 * @param {number} width
 * @param {number} height
 * @returns {PixelCanvas}  a new canvas element, augmented with `ctx` property, which is also augmented
 */
/**
 * @overload
 * @param {HTMLImageElement | HTMLCanvasElement | ImageBitmap | ImageData} source  image to copy
 * @returns {PixelCanvas}  a new canvas element, augmented with `ctx` property, which is also augmented
 */
/**
 * @overload
 * @returns {PixelCanvas}  a new canvas element, augmented with `ctx` property, which is also augmented
 */
function make_canvas(width, height) {
	const image = width;


	const new_canvas = /** @type {PixelCanvas} */ (E("canvas"));
	const new_ctx = /** @type {PixelContext} */ (new_canvas.getContext("2d"));

	new_canvas.ctx = new_ctx;

	new_ctx.disable_image_smoothing = () => {
		new_ctx.imageSmoothingEnabled = false;
		// condition is to avoid a deprecation warning in Firefox
		if (new_ctx.imageSmoothingEnabled !== false) {
			// @ts-ignore
			new_ctx.mozImageSmoothingEnabled = false;
			// @ts-ignore
			new_ctx.webkitImageSmoothingEnabled = false;
			// @ts-ignore
			new_ctx.msImageSmoothingEnabled = false;
		}
	};
	new_ctx.enable_image_smoothing = () => {
		new_ctx.imageSmoothingEnabled = true;
		if (new_ctx.imageSmoothingEnabled !== true) {
			// @ts-ignore
			new_ctx.mozImageSmoothingEnabled = true;
			// @ts-ignore
			new_ctx.webkitImageSmoothingEnabled = true;
			// @ts-ignore
			new_ctx.msImageSmoothingEnabled = true;
		}
	};

	// @TODO: simplify the abstraction by defining setters for width/height
	// that reset the image smoothing to disabled
	// and make image smoothing a parameter to make_canvas

	new_ctx.copy = (image) => {
		// @ts-ignore
		new_canvas.width = image.naturalWidth || image.width;
		// @ts-ignore
		new_canvas.height = image.naturalHeight || image.height;

		// setting width/height resets image smoothing (along with everything)
		new_ctx.disable_image_smoothing();

		if (image instanceof ImageData) {
			new_ctx.putImageData(image, 0, 0);
		} else {
			new_ctx.drawImage(image, 0, 0);
		}
	};

	if (width && height) {
		// make_canvas(width, height)
		new_canvas.width = width;
		new_canvas.height = height;
		// setting width/height resets image smoothing (along with everything)
		new_ctx.disable_image_smoothing();
	} else if (image) {
		// make_canvas(image)
		new_ctx.copy(image);
	}

	return new_canvas;
}

/**
 * Gives a canvas's memory back now, not when the browser gets to it.
 * @param {HTMLCanvasElement | null | undefined} canvas
 */
function free_canvas(canvas) {
	if (canvas) {
		canvas.width = 1;
		canvas.height = 1;
	}
}

/**
 * The pixels of a small part of the picture.
 * WHY through a canvas of its own: after anything was drawn on a big one, the first
 * read of it takes as long as reading all of it, however small the part (170 ms
 * instead of 27, D-063). (All of it is read faster without: 640 ms, not 820.)
 * @param {HTMLCanvasElement} canvas
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @returns {ImageData}
 */
function read_part(canvas, x, y, width, height) {
	const { ctx } = make_canvas(width, height);
	ctx.drawImage(canvas, x, y, width, height, 0, 0, width, height);
	return ctx.getImageData(0, 0, width, height);
}

/**
 * The exact color of a pixel.
 * WHY not the pixel alone: Brave changes some of the values that are read by one, in
 * a single pixel nearly always (black became #000100). On a canvas full of the
 * color most stay as they are: the middle one is right (D-063 Am. 3).
 * @param {HTMLCanvasElement} canvas
 * @param {number} x
 * @param {number} y
 * @returns {number[]} [r, g, b, a], 0-255
 */
function read_color(canvas, x, y) {
	const size = 32;
	const { ctx } = make_canvas(size, size);
	ctx.disable_image_smoothing();
	ctx.drawImage(canvas, x, y, 1, 1, 0, 0, size, size);
	const { data } = ctx.getImageData(0, 0, size, size);
	return [0, 1, 2, 3].map((channel) => data.filter((_value, i) => i % 4 === channel).sort()[size * size / 2]);
}

/**
 * WHY help/: the operation icons kept their upstream folder when Help Topics was removed (D-025).
 * @param {string} file_name  name of an image file in the help/ folder, including extension
 * @returns {HTMLImageElement}  an image element
 */
function get_help_folder_icon(file_name) {
	const icon_img = new Image();
	icon_img.src = `help/${file_name}`;
	return icon_img;
}

/**
 * @param {Tool} tool
 * @returns {HTMLImageElement}  an image element representing the tool
 */
function get_icon_for_tool(tool) {
	return get_help_folder_icon(tool.help_icon);
}

/**
 * not to be confused with load_image_from_uri
 * @param {string} src  URI of an image
 * @returns {Promise<HTMLImageElement>}  an image element
 */
function load_image_simple(src) {
	return new Promise((resolve, reject) => {
		const img = new Image();

		img.onload = () => { resolve(img); };
		img.onerror = () => { reject(new Error(`failed to load image from ${src}`)); };

		img.src = src;
	});
}

/** @type {Record<string, Promise<void>>} */
const script_loads = {};
/**
 * Loads a classic script (a library that defines globals) once, on first use.
 * WHY (D-033): UPNG.js, UTIF.js, bmp.js, anypalette, FileSaver.js and font-detective.js
 * serve only rare actions (TIFF/BMP, palette files, some saves, the font
 * list); loading them at start cost ~310 KiB of heap in every session. They
 * stay in the Service Worker precache, so this works offline.
 * @param {string} src  path relative to the page, e.g. "lib/UTIF.js"
 * @returns {Promise<void>}
 */
function load_script(src) {
	script_loads[src] ??= append_script(src).catch((error) => {
		// Forget the failure: a later attempt may work (e.g. server back up).
		delete script_loads[src];
		throw error;
	});
	return script_loads[src];
}
/** Libraries that expect another one to be there already (bmp.js: UPNG.quantize, for bitmaps with a palette). */
const SCRIPT_NEEDS = { "lib/UPNG.js": "lib/pako-2.2.0.min.js", "lib/UTIF.js": "lib/pako-2.2.0.min.js", "lib/bmp.js": "lib/UPNG.js" };
/** @param {string} src */
async function append_script(src) {
	if (src in SCRIPT_NEEDS) {
		await load_script(SCRIPT_NEEDS[src]);
	}
	await new Promise((resolve, reject) => {
		const script = document.createElement("script");
		script.src = src;
		script.onload = resolve;
		script.onerror = () => {
			script.remove();
			const error = new Error(`failed to load ${src}`);
			// @ts-ignore
			error.code = "script-load-failure";
			reject(error);
		};
		document.head.append(script);
	});
}

/**
 * @param {Tool[]} tools  an array of selected tools
 * @returns {HTMLImageElement | HTMLCanvasElement}  an icon representing the tools
 */
function get_icon_for_tools(tools) {
	if (tools.length === 1) {
		return get_icon_for_tool(tools[0]);
	}
	const icon_canvas = make_canvas(16, 16);

	Promise.all(tools.map((tool) => load_image_simple(`help/${tool.help_icon}`)))
		.then((icons) => {
			icons.forEach((icon, i) => {
				const w = icon_canvas.width / icons.length;
				const x = i * w;
				const h = icon_canvas.height;
				const y = 0;
				icon_canvas.ctx.drawImage(icon, x, y, w, h, x, y, w, h);
			});
		});
	return icon_canvas;
}

/**
 * does NOT accept a file extension itself as input - if input does not have a dot, returns empty string
 * @param {string} file_path_or_name  path or name of a file
 * @returns {string}  file extension without the dot
 */
function get_file_extension(file_path_or_name) {
	return file_path_or_name.match(/\.([^./]+)$/)?.[1] || "";
}

/**
 * Converts an RGB color value to HSL. Conversion formula
 * adapted from http://en.wikipedia.org/wiki/HSL_color_space.
 * Assumes r, g, and b are contained in the set [0, 255] and
 * returns h, s, and l in the set [0, 1].
 *
 * @param   {number}  r  The red color value
 * @param   {number}  g  The green color value
 * @param   {number}  b  The blue color value
 * @return  {[number, number, number]}  The HSL representation
 */
function rgb_to_hsl(r, g, b) {
	r /= 255; g /= 255; b /= 255;

	var max = Math.max(r, g, b), min = Math.min(r, g, b);
	var h, s, l = (max + min) / 2;

	if (max == min) {
		h = s = 0; // achromatic
	} else {
		var d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

		switch (max) {
			case r: h = (g - b) / d + (g < b ? 6 : 0); break;
			case g: h = (b - r) / d + 2; break;
			case b: h = (r - g) / d + 4; break;
		}

		h /= 6;
	}

	return [h, s, l];
}

// #region Coordinate Transformations
/**
 * @param {{ clientX: number, clientY: number }} client_point e.g. a MouseEvent
 * @returns {{ x: number, y: number }} canvas coordinates
 */
function to_canvas_coords({ clientX, clientY }) {
	if (clientX === undefined || clientY === undefined) {
		throw new TypeError("clientX and clientY must be defined (not {x, y} or x, y or [x, y])");
	}
	const rect = window.canvas_bounding_client_rect;
	return {
		x: ~~((clientX - rect.left) / rect.width * main_canvas.width),
		y: ~~((clientY - rect.top) / rect.height * main_canvas.height),
	};
}
/**
 * @param {{ x: number, y: number }} canvas_point
 * @returns {{ clientX: number, clientY: number }} client coordinates
 */
function from_canvas_coords({ x, y }) {
	const rect = window.canvas_bounding_client_rect;
	return {
		clientX: ~~(x / main_canvas.width * rect.width + rect.left),
		clientY: ~~(y / main_canvas.height * rect.height + rect.top),
	};
}
/**
 * The canvas area's padding (CSS px): where the canvas starts in it.
 * WHY the style attribute first (D-053): the Just UI centers the canvas with
 * it in every frame of a zoom, and a computed style makes the browser work
 * out the styles of the page at once.
 */
function get_canvas_padding() {
	const { paddingLeft, paddingTop } = $canvas_area[0].style;
	return {
		left: parseFloat(paddingLeft || $canvas_area.css("padding-left")),
		top: parseFloat(paddingTop || $canvas_area.css("padding-top")),
	};
}
// #endregion


/**
 * Checks if the browser supports vertical writing mode for textareas.
 * @returns {boolean} True if vertical writing mode is supported, false otherwise.
 */
function supports_vertical_writing_mode() {
	const el = document.createElement("textarea");
	el.style.writingMode = "vertical-rl";
	// @ts-ignore
	el.style.webkitWritingMode = "vertical-rl";
	// @ts-ignore
	el.style.msWritingMode = "vertical-rl";
	// @ts-ignore
	el.style.mozWritingMode = "vertical-rl";
	// not sure if this "hiding" is needed given that it'll be removed immediately...
	el.style.position = "absolute";
	// el.style.opacity = "0";
	el.style.top = "-9999px";
	document.body.appendChild(el);

	const computed = getComputedStyle(el);
	// Need to check properties of `computed` BEFORE removing the element, in Firefox.
	// @ts-ignore
	const supported = computed.writingMode === "vertical-rl" || computed.webkitWritingMode === "vertical-rl" || computed.msWritingMode === "vertical-rl" || computed.mozWritingMode === "vertical-rl";
	document.body.removeChild(el);

	return supported;
}


export {
	$G,
	E,
	TAU,
	debounce,
	free_canvas,
	read_color,
	read_part,
	from_canvas_coords,
	get_canvas_padding,
	get_file_extension,
	get_help_folder_icon,
	get_icon_for_tool,
	get_icon_for_tools,
	get_rgba_from_color,
	load_image_simple,
	load_script,
	make_canvas,
	make_css_cursor,
	memoize_synchronous_function,
	render_access_key,
	rgb_to_hsl,
	supports_vertical_writing_mode,
	to_canvas_coords
};
// Temporary globals until all dependent code is converted to ES Modules
window.$G = $G; // used by app-localization.js
window.make_canvas = make_canvas; // used by app-state.js
