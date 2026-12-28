// @ts-check
/* global localize */

// import { localize } from "./app-localization.js";

/** @type {ImageFileFormat[]} */
let image_formats = [];
/**
 * @param {string} mime_type
 * @param {string} name_and_exts
 * @param {ImageFileFormat[]} [target_array]
 */
const add_image_format = (mime_type, name_and_exts, target_array = image_formats) => {
	// Note: some localizations have commas instead of semicolons to separate file extensions
	// Assumption: file extensions are never localized
	const format = {
		formatID: mime_type,
		mimeType: mime_type,
		name: localize(name_and_exts).replace(/\s+\([^(]+$/, ""),
		nameWithExtensions: localize(name_and_exts),
		extensions: [],
	};
	const ext_regexp = /\*\.([^);,]+)/g;
	let match;
	// eslint-disable-next-line no-cond-assign
	while (match = ext_regexp.exec(name_and_exts)) {
		const ext = match[1];
		format.extensions.push(ext);
	}

	target_array.push(format);
};
// First file extension in a parenthetical defines default for the format.
// Strings are localized in add_image_format, don't need localize() here.
add_image_format("image/png", "PNG (*.png)");
add_image_format("image/webp", "WebP (*.webp)");
add_image_format("image/gif", "GIF (*.gif)");
add_image_format("image/tiff", "TIFF (*.tif;*.tiff)");
add_image_format("image/jpeg", "JPEG (*.jpg;*.jpeg;*.jpe;*.jfif)");
add_image_format("image/x-bmp-1bpp", "Monochrome Bitmap (*.bmp;*.dib)");
add_image_format("image/x-bmp-4bpp", "16 Color Bitmap (*.bmp;*.dib)");
add_image_format("image/x-bmp-8bpp", "256 Color Bitmap (*.bmp;*.dib)");
add_image_format("image/bmp", "24-bit Bitmap (*.bmp;*.dib)");

/** Not a picture: Windows 11 Paint's file with layers (D-098). @type {ImageFileFormat[]} */
const project_formats = [];
const PROJECT_FORMAT = "application/x-paint";
add_image_format(PROJECT_FORMAT, "Paint project (*.paint)", project_formats);

// The palette formats AnyPalette can write: [id, name, file extensions], in
// its order. WHY a copy: anypalette (378 KB) loads on first use (D-033), but
// the file dialogs need this list before that. tests/smoke.spec.js checks it
// against AnyPalette.formats, so a library update cannot leave it stale.
/** @type {[string, string, string[]][]} */
const writable_palette_formats = [
	["PAINT_SHOP_PRO_PALETTE", "Paint Shop Pro palette", ["psppalette", "pal"]],
	["RIFF_PALETTE", "RIFF PAL", ["pal"]],
	["PAINTDOTNET_PALETTE", "Paint.NET palette", ["txt"]],
	["GIMP_PALETTE", "GIMP palette", ["gpl", "gimp", "colors"]],
	["KDE_RGB_PALETTE", "KolourPaint palette", ["colors"]],
	["SKENCIL_PALETTE", "Skencil palette", ["spl"]],
	["SKETCH_JSON_PALETTE", "Sketch palette", ["sketchpalette"]],
	["SK1_PALETTE", "sK1 palette", ["skp"]],
	["ADOBE_SWATCH_EXCHANGE_PALETTE", "Adobe Swatch Exchange", ["ase"]],
	["STAROFFICE_PALETTE", "StarOffice Colors", ["soc"]],
	["CSS_VARIABLES", "CSS variables", ["css"]],
	["SCSS_VARIABLES", "SCSS variables", ["scss"]],
	["SASS_VARIABLES", "SASS variables", ["sass"]],
	["LESS_VARIABLES", "LESS variables", ["less"]],
	["STYLUS_VARIABLES", "Stylus variables", ["styl"]],
	["HOMESITE_PALETTE", "Homesite palette", ["hpl"]],
	["ADOBE_COLOR_SWATCH_PALETTE", "Adobe Color Swatch", ["aco"]],
	["ADOBE_COLOR_TABLE_PALETTE", "Adobe Color Table", ["act"]],
	["STARCRAFT_PALETTE", "StarCraft palette", ["pal"]],
	["STARCRAFT_PADDED", "StarCraft terrain palette", ["wpe"]],
];

/** @type {PaletteFileFormat[]} */
const palette_formats = [];
for (const [format_id, name, extensions] of writable_palette_formats) {
	const inside_parens = extensions.map((extension) => `*.${extension}`).join(";");
	palette_formats.push({
		formatID: format_id,
		name,
		nameWithExtensions: `${name} (${inside_parens})`,
		extensions,
	});
}
palette_formats.sort((a, b) =>
	// Order important formats first, starting with RIFF PAL format:
	+(b.formatID === "RIFF_PALETTE") - +(a.formatID === "RIFF_PALETTE") ||
	+(b.formatID === "GIMP_PALETTE") - +(a.formatID === "GIMP_PALETTE") ||
	0
);

export { PROJECT_FORMAT, image_formats, palette_formats, project_formats };
