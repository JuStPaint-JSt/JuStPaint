// @ts-check

// @TODO: maybe replace this module with localforage or similar
// (but need to address asynchronous concerns if doing that)

/** @type {LocalStore} */
const localStore = {
	/**
	 * See overrides in interface LocalStore.
	 * @param {string | string[] | Record<string, string>} key_or_keys_or_pairs
	 * @param {((error: Error, value_or_values?: string) => void) | ((error: Error, value_or_values?: Record<string, string>) => void)} callback
	 */
	get(key_or_keys_or_pairs, callback) {
		let obj;
		try {
			if (typeof key_or_keys_or_pairs === "string") {
				const key = key_or_keys_or_pairs;
				const item = localStorage.getItem(key);
				if (item) {
					obj = JSON.parse(item);
				}
			} else {
				obj = {};
				if (Array.isArray(key_or_keys_or_pairs)) {
					const keys = key_or_keys_or_pairs;
					for (let i = 0, len = keys.length; i < len; i++) {
						const key = keys[i];
						const item = localStorage.getItem(key);
						if (item) {
							obj[key] = JSON.parse(item);
						}
					}
				} else {
					const keys_obj = key_or_keys_or_pairs;
					for (const key in keys_obj) {
						let defaultValue = keys_obj[key];
						const item = localStorage.getItem(key);
						if (item) {
							obj[key] = JSON.parse(item);
						} else {
							obj[key] = defaultValue;
						}
					}
				}
			}
		} catch (error) {
			callback(error);
			return;
		}
		callback(null, obj);
	},
	/**
	 * See overrides in interface LocalStore.
	 * @param {string | Record<string, string>} key_or_pairs
	 * @param {string | ((error: Error) => void)} value_or_callback
	 * @param {(error: Error) => void} [callback]
	 */
	set(key_or_pairs, value_or_callback, callback) {
		let to_set;
		if (typeof key_or_pairs === "string") {
			to_set = {
				[key_or_pairs]: value_or_callback,
			};
		} else if (Array.isArray(key_or_pairs)) {
			throw new TypeError("Cannot set an array of keys (to what?)");
		} else {
			to_set = key_or_pairs;
			callback = /** @type {(error: Error) => void} */ (value_or_callback);
		}
		for (const key in to_set) {
			const value = to_set[key];
			try {
				localStorage.setItem(key, JSON.stringify(value));
			} catch (error) {
				error.quotaExceeded = error.code === 22 || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.number === -2147024882;
				callback(error);
				return;
			}
		}
		return callback(null);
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
 */

const autosave_store = {
	/**
	 * @param {string} key - `image#<session id>`
	 * @returns {Promise<Blob | undefined>}
	 */
	get: async (key) => {
		/** @type {Autosave | undefined} */
		const autosave = await autosave_transaction("readonly", (store) => store.get(key));
		return autosave?.image;
	},
	/**
	 * @param {string} key
	 * @param {Blob} image - a PNG
	 * @returns {Promise<void>}
	 */
	set: async (key, image) => {
		/** @type {Autosave} */
		const autosave = { image, saved: Date.now() };
		await autosave_transaction("readwrite", (store) => { store.put(autosave, key); });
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
	 * @returns {Promise<[string, Blob][]>}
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
			.map((key, i) => ({ key: String(key), autosave: autosaves[i] }))
			.sort((a, b) => b.autosave.saved - a.autosave.saved)
			.map(({ key, autosave }) => /** @type {[string, Blob]} */([key, autosave.image]));
	},
};

export { autosave_store, localStore };

