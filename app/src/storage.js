// @ts-check

/** Settings > "Ask about unsaved drawings" (D-074 Am. 2). */
const ASK_KEY = "jspaint ask about unsaved drawings";
/** Whether the start asks about a drawing that was closed without saving: yes, until turned off. */
const asks_about_unsaved = () => {
	try {
		return localStorage[ASK_KEY] !== "off";
	} catch {
		return true;
	}
};
/** @param {boolean} on */
const set_asks_about_unsaved = (on) => {
	try {
		localStorage[ASK_KEY] = on ? "on" : "off";
	} catch { /* storage blocked: no drawings to ask about either */ }
};

/** Settings > "Remember recent drawings" (D-079): "off", or since when (ms since 1970). */
const RECENT_KEY = "jspaint recent drawings";
/**
 * Drawings stored from this moment on are in File > Recent: 0 unless it was turned off once
 * (that empties the list), Infinity while it is off.
 */
const recent_since = () => {
	try {
		return localStorage[RECENT_KEY] === "off" ? Infinity : Number(localStorage[RECENT_KEY] ?? 0) || 0;
	} catch {
		return Infinity;
	}
};
const remembers_recent = () => recent_since() !== Infinity;
/** @param {boolean} on */
const set_remembers_recent = (on) => {
	try {
		localStorage[RECENT_KEY] = on ? String(Date.now()) : "off";
	} catch { /* storage blocked: no drawings to remember either */ }
};

const localStore = {
	/**
	 * @param {Record<string, unknown>} defaults the keys to read, and what they are if nothing is stored
	 * @param {(error: Error | null, values?: Record<string, unknown>) => void} callback
	 */
	get(defaults, callback) {
		const values = {};
		try {
			for (const key in defaults) {
				const item = localStorage.getItem(key);
				values[key] = item ? JSON.parse(item) : defaults[key];
			}
		} catch (error) {
			callback(error);
			return;
		}
		callback(null, values);
	},
	/**
	 * @param {Record<string, unknown>} values
	 * @param {(error: Error | null) => void} callback
	 */
	set(values, callback) {
		try {
			for (const key in values) {
				localStorage.setItem(key, JSON.stringify(values[key]));
			}
		} catch (error) {
			callback(error);
			return;
		}
		callback(null);
	},
};

// Autosaved images (D-034).
// WHY IndexedDB and not localStorage: a PNG data URL of a big image does not
// fit in localStorage (~5 MB per origin), so big images had no backup, and
// `toDataURL` blocked the app for hundreds of ms. IndexedDB stores the Blob
// from the async `toBlob` (or the opened PNG file itself, D-035), and its
// quota is a share of the disk.
const AUTOSAVE_DB = "justpaint";
const AUTOSAVE_STORE = "autosaves";

/** @type {Promise<IDBDatabase> | undefined} */
let autosave_db;

/**
 * Wraps one transaction; resolves with the request's result when it commits.
 * @template T
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T> | void} action
 * @returns {Promise<T | undefined>}
 */
async function autosave_transaction(mode, action) {
	const db = await open_autosave_db();
	return new Promise((resolve, reject) => {
		let transaction;
		try {
			transaction = db.transaction(AUTOSAVE_STORE, mode);
		} catch (error) {
			// The connection was closed (e.g. site data cleared): reopen next time.
			autosave_db = undefined;
			throw error;
		}
		const request = action(transaction.objectStore(AUTOSAVE_STORE));
		transaction.oncomplete = () => resolve(request ? request.result : undefined);
		// WHY only onabort: a failed request aborts the transaction, and only then
		// is transaction.error set (in onerror it is still null). A full disk
		// ends here as a QuotaExceededError.
		transaction.onabort = () => reject(transaction.error);
	});
}

/** @returns {Promise<IDBDatabase>} */
function open_autosave_db() {
	autosave_db ??= new Promise((resolve, reject) => {
		const request = indexedDB.open(AUTOSAVE_DB, 2);
		request.onupgradeneeded = () => {
			const db = request.result;
			// WHY drop version 1: it stored bare Blobs; version 2 stores
			// { image, saved } for the newest-first list. No migration: the app was
			// never published with version 1 (D-035, D-034 Amendment).
			if (db.objectStoreNames.contains(AUTOSAVE_STORE)) {
				db.deleteObjectStore(AUTOSAVE_STORE);
			}
			db.createObjectStore(AUTOSAVE_STORE);
		};
		request.onsuccess = () => {
			const db = request.result;
			// WHY: a closed connection stays closed; forget it so the next save
			// opens the database again instead of failing until a reload.
			db.onclose = () => {
				autosave_db = undefined;
			};
			db.onversionchange = () => {
				db.close();
				autosave_db = undefined;
			};
			resolve(db);
		};
		request.onerror = () => reject(request.error);
	}).catch((error) => {
		autosave_db = undefined; // try again next time
		throw error;
	});
	return autosave_db;
}

/**
 * @typedef {object} Autosave
 * @property {Blob} image - a PNG
 * @property {number} saved - when it was stored (ms since 1970), for the newest-first list
 * @property {AutosavedFile} [file] - none: nobody drew on it yet, or the recent drawings are not
 *   remembered, or it is from before 2.1 (D-079)
 * @property {StoredLayers} [layers] - none: a plain picture. `image` always has all of it, for the lists and
 *   for a version without layers
 */
/**
 * The layers of a drawing (D-094), the lowest first; `image`: a PNG, null for an empty one.
 * @typedef {{ list: { image: Blob | null, hidden: boolean }[], active: number, background: { color: string, hidden: boolean } }} StoredLayers
 */
/**
 * What the drawing is called and what Save makes of it.
 * @typedef {object} AutosavedFile
 * @property {string} name - "" for a drawing that was never in a file
 * @property {string} format - an image format's ID
 * @property {boolean} [saved] - whether the file has all of it
 * @property {FileSystemFileHandle} [handle] - the file itself, where the browser gives one (D-102): no path, and only for this browser
 * @property {Date | null} [last_saved] - with it: when it was changed last, as far as this drawing knows
 */

const autosave_store = {
	/**
	 * @param {string} key - `image#<session id>`
	 * @returns {Promise<Autosave | undefined>}
	 */
	get: (key) => autosave_transaction("readonly", (store) => store.get(key)),
	/**
	 * @param {string} key
	 * @param {Blob} image - a PNG
	 * @param {AutosavedFile} [file]
	 * @param {StoredLayers} [layers]
	 * @returns {Promise<number>} its `saved`
	 */
	set: async (key, image, file, layers) => {
		/** @type {Autosave} */
		const autosave = { image, saved: Date.now(), ...(file && { file }), ...(layers && { layers }) };
		await autosave_transaction("readwrite", (store) => { store.put(autosave, key); });
		return autosave.saved;
	},
	/**
	 * For a drawing whose picture is stored already: what its file is called now, and that it was here now.
	 * @param {string} key
	 * @param {number} stored_at `saved` of the autosave that has the picture. Another one is newer (a second
	 *   window with the same drawing) and stays as it is, and one that was removed does not come back.
	 * @param {AutosavedFile} [file]
	 * @returns {Promise<number>} its `saved`
	 */
	update: async (key, stored_at, file) => {
		await autosave_transaction("readwrite", (store) => {
			const request = store.get(key);
			request.onsuccess = () => {
				/** @type {Autosave | undefined} */
				const autosave = request.result;
				if (autosave?.saved === stored_at) {
					stored_at = Date.now();
					delete autosave.file;
					store.put({ ...autosave, saved: stored_at, ...(file && { file }) }, key);
				}
			};
		});
		return stored_at;
	},
	/**
	 * @param {string} key
	 * @returns {Promise<void>}
	 */
	remove: async (key) => {
		await autosave_transaction("readwrite", (store) => { store.delete(key); });
	},
	/**
	 * All autosaves, the newest first.
	 * @returns {Promise<[string, Autosave][]>}
	 */
	entries: async () => {
		/** @type {IDBValidKey[]} */
		let keys = [];
		/** @type {Autosave[]} */
		let autosaves = [];
		await autosave_transaction("readonly", (store) => {
			const keys_request = store.getAllKeys();
			const values_request = store.getAll();
			keys_request.onsuccess = () => { keys = keys_request.result; };
			values_request.onsuccess = () => { autosaves = values_request.result; };
		});
		return keys
			.map((key, i) => /** @type {[string, Autosave]} */([String(key), autosaves[i]]))
			.sort(([, a], [, b]) => b.saved - a.saved);
	},
};

export { asks_about_unsaved, autosave_store, localStore, recent_since, remembers_recent, set_asks_about_unsaved, set_remembers_recent };

