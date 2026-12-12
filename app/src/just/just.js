// @ts-check
// The "Just" UI: Windows 11 Paint chrome for the Just Light / Just Dark themes
// (D-031, D-036). Imported by app.js only when a Just theme is in use.
// Stage B: only the status bar, to prove the UI-family seam; the rest of the
// chrome comes in stage C (docs/JUST-INVENTORY.md).

/**
 * Builds the Just chrome into the app layout.
 * @param {object} parts
 * @param {JQuery<HTMLDivElement>} parts.$V the app's vertical layout box
 * @param {JQuery<HTMLDivElement>} parts.$status_position shared status field
 * @param {JQuery<HTMLDivElement>} parts.$status_size shared status field
 * @returns {UIChrome}
 */
function build_just_chrome({ $V, $status_position, $status_size }) {
	const status_bar = document.createElement("div");
	status_bar.className = "just-status-bar";
	$V.append(status_bar);

	return {
		set_active(active) {
			status_bar.hidden = !active;
			if (active) {
				status_bar.append($status_position[0], $status_size[0]);
			}
		},
	};
}

export { build_just_chrome };
