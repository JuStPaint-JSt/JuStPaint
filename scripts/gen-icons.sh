#!/usr/bin/env bash
# Dev-only: builds app/images/icons/*.png and app/favicon.ico from one master
# PNG (the old Lite's 512x512.png, D-017). Needs ImageMagick 7 (`magick`).
#
# Usage: scripts/gen-icons.sh <master.png>
#
# WHY trim + extent: the master's artwork is off-center (left margin 28 px,
# right 56 px). Trimming to the visible pixels and placing them centered on a
# square canvas fixes that; each size is resized from the master (not from the
# next size up) so small icons are not blurred twice.
# WHY 256 colors: the AI-made master has ~16k colors of noise; a 256-color
# palette looks the same and is ~4x smaller. NOT the `PNG8:` prefix: it keeps
# only on/off transparency (jagged edges); a plain palette PNG keeps the
# anti-aliased alpha levels in its tRNS chunk.
set -euo pipefail

master=${1:?usage: scripts/gen-icons.sh <master.png>}
out=$(dirname "$0")/../app
fill=90 # artwork's longer side, in % of the icon size

render() { # <size> <output>
	local size=$1 box=$(( $1 * fill / 100 ))
	magick "$master" -trim +repage \
		-filter Lanczos -resize "${box}x${box}" \
		-background none -gravity center -extent "${size}x${size}" \
		-dither None -colors 256 \
		-strip -define png:compression-level=9 \
		"$2"
}

for size in 16 32 36 48 72 96 128 144 192 512; do
	render "$size" "$out/images/icons/${size}x${size}.png"
done

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for size in 16 32 48; do render "$size" "$tmp/$size.png"; done
magick "$tmp/16.png" "$tmp/32.png" "$tmp/48.png" "$out/favicon.ico"
