// @ts-check
/* global localize */
import { $DialogWindow } from "./$ToolWindow.js";
// import { localize } from "./app-localization.js";
import { $G, E } from "./helpers.js";
import { showMessageBox } from "./msgbox.js";
import { autosave_store } from "./storage.js";

/** @type {OSGUI$Window & I$DialogWindow} */
let $storage_manager;
let $quota_exceeded_window;
let ignoring_quota_exceeded = false;

async function storage_quota_exceeded() {
	if ($quota_exceeded_window) {
		$quota_exceeded_window.close();
		$quota_exceeded_window = null;
	}
	if (ignoring_quota_exceeded) {
		return;
	}
	const { promise, $window } = showMessageBox({
		title: localize("Storage Error"),
		messageHTML: `
			<p>${localize("JuStPaint normally keeps a local backup of images you edit.")}</p>
			<p>${localize("However, it has run out of space to do so.")}</p>
			<p>${localize("You can still save the current image with <b>File > Save</b>. You should save frequently, or free up space for backups.")}</p>
		`,
		buttons: [
			{ label: localize("Manage Storage"), value: "manage", default: true },
			{ label: localize("Ignore"), value: "ignore" },
		],
		iconID: "warning",
	});
	$quota_exceeded_window = $window;
	const result = await promise;
	if (result === "ignore") {
		ignoring_quota_exceeded = true;
	} else if (result === "manage") {
		ignoring_quota_exceeded = false;
		manage_storage();
	}
}

function manage_storage() {
	if ($storage_manager) {
		$storage_manager.close();
	}
	$storage_manager = $DialogWindow();
	$storage_manager.title(localize("Manage Storage")).addClass("storage-manager squish");
	// @TODO: way to remove all (with confirmation)
	const $table = $(E("table")).appendTo($storage_manager.$main);
	const $message = $(E("p")).appendTo($storage_manager.$main).html(
		localize("Any images you've saved to your computer with <b>File > Save</b> will not be affected.")
	);
	const $close = $storage_manager.$Button(localize("Close"), () => {
		$storage_manager.close();
	});
	/** @type {string[]} */
	const thumbnail_urls = [];
	let closed = false;
	$storage_manager.on("close", () => {
		closed = true;
		thumbnail_urls.forEach((url) => URL.revokeObjectURL(url));
	});

	/**
	 * @param {string} k
	 * @param {Blob} blob
	 * @param {boolean} is_open in this window or another one
	 */
	const addRow = (k, blob, is_open) => {
		const $tr = $(E("tr")).appendTo($table);

		const thumbnail_url = URL.createObjectURL(blob);
		thumbnail_urls.push(thumbnail_url);
		const $img = $(E("img")).attr({ src: thumbnail_url }).addClass("thumbnail-img");
		const $remove = $(E("button")).text(localize("Remove")).addClass("remove-button").attr("type", "button");
		const href = `#${k.replace("image#", "local:")}`;
		const target = "_blank";
		const $open_link = $(E("a")).attr({ href, target }).text(localize("Open"));
		const $thumbnail_open_link = $(E("a")).attr({ href, target }).addClass("thumbnail-container");
		$thumbnail_open_link.append($img);
		if (is_open) {
			// WHY no link: one drawing in two windows would overwrite itself.
			$thumbnail_open_link.removeAttr("href");
			$open_link.removeAttr("href").text(localize("Already open"));
		}
		$(E("td")).append($thumbnail_open_link).appendTo($tr);
		$(E("td")).append($open_link).appendTo($tr);
		$(E("td")).append($remove).appendTo($tr);

		$remove.on("click", () => {
			// Focus the next or previous row's remove button, or the close button if there are no more rows.
			// Try focusing controls in reverse order of priority, so the highest priority control gets focus.
			$close.focus();
			$tr.prev().find(".remove-button").focus();
			$tr.next().find(".remove-button").focus();

			autosave_store.remove(k).then(() => { $G.triggerHandler("storage-freed", [k]); }, (error) => {
				window.console?.log("Could not remove the autosave:", error);
			});
			$tr.remove();
			if ($table.find("tr").length == 0) {
				$message.html(`<p>${localize("All clear!")}</p>`);
			}
		});
	};

	// (Autosaves live in IndexedDB since D-034, the newest first (D-035); this dialog only manages images.)
	Promise.all([autosave_store.entries(), navigator.locks?.query()]).then(([entries, locks]) => {
		if (closed) return;
		for (const [k, { image }] of entries) {
			if (k.match(/^image#/)) {
				// (Its lock: see lock_name() in sessions.js.)
				addRow(k, image, Boolean(locks?.held.some(({ name }) => name === k.replace("image#", "drawing "))));
			}
		}
		if ($table.find("tr").length == 0) {
			$message.html(`<p>${localize("All clear!")}</p>`);
			$close.focus();
		}
		$storage_manager.center();
		// WHY first(): focusing every button left the last one focused, so the
		// list opened scrolled to the bottom; the newest image is at the top (D-035).
		$storage_manager.find(".remove-button").first().trigger("focus");
	}, () => {
		if (closed) return;
		// @TODO: DRY with similar message
		// @TODO: instructions for your browser; it's called Cookies in chrome/chromium at least, and "storage" gives NO results
		$message.html(`<p>${localize("Please enable local storage in your browser's settings for local backup. It may be called Cookies, Storage, or Site Data.")}</p>`);
	});

	$storage_manager.$content.width(450);
	$storage_manager.center();
}

export {
	manage_storage, storage_quota_exceeded
};

