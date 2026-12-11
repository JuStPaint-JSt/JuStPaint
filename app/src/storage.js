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
// from the async `toBlob`, and its quota is a share of the disk.
const AUTOSAVE_DB = "justpaint";
const AUTOSAVE_STORE = "autosaves";
const AUTOSAVE_KEY_PREFIX = "image#";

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
		const request = indexedDB.open(AUTOSAVE_DB, 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore(AUTOSAVE_STORE);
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
	}).then(async (db) => {
		await move_legacy_autosaves(db);
		return db;
	}, (error) => {
		autosave_db = undefined; // try again next time
		throw error;
	});
	return autosave_db;
}

/**
 * Up to v1.5 autosaves were PNG data URLs in localStorage. They move here
 * once, when the database opens, and are then removed from localStorage.
 * An entry already in IndexedDB is newer and wins.
 * @param {IDBDatabase} db
 */
async function move_legacy_autosaves(db) {
	/** @type {[string, Blob][]} */
	const legacy = [];
	/** @type {string[]} */
	let keys;
	try {
		keys = Object.keys(localStorage).filter((key) => key.startsWith(AUTOSAVE_KEY_PREFIX));
	} catch (_error) {
		return; // localStorage blocked: nothing to move
	}
	for (const key of keys) {
		// One by one: a broken entry stays where it was, the rest still move.
		try {
			let uri = localStorage.getItem(key);
			if (uri?.[0] === '"') {
				uri = JSON.parse(uri);
			}
			if (!uri?.startsWith("data:")) continue;
			legacy.push([key, await (await fetch(uri)).blob()]);
		} catch (error) {
			window.console?.log(`Could not read the old autosave ${key}:`, error);
		}
	}
	if (legacy.length === 0) return;
	await new Promise((resolve, reject) => {
		const transaction = db.transaction(AUTOSAVE_STORE, "readwrite");
		const store = transaction.objectStore(AUTOSAVE_STORE);
		for (const [key, blob] of legacy) {
			const request = store.getKey(key);
			request.onsuccess = () => {
				if (request.result === undefined) {
					store.put(blob, key);
				}
			};
		}
		transaction.oncomplete = resolve;
		transaction.onabort = () => reject(transaction.error); // (see autosave_transaction)
	});
	for (const [key] of legacy) {
		localStorage.removeItem(key);
	}
}

const autosave_store = {
	/**
	 * @param {string} key - `image#<session id>`
	 * @returns {Promise<Blob | undefined>}
	 */
	get: (key) => autosave_transaction("readonly", (store) => store.get(key)),
	/**
	 * @param {string} key
	 * @param {Blob} blob - a PNG
	 * @returns {Promise<void>}
	 */
	set: async (key, blob) => {
		await autosave_transaction("readwrite", (store) => { store.put(blob, key); });
	},
	/**
	 * @param {string} key
	 * @returns {Promise<void>}
	 */
	remove: async (key) => {
		await autosave_transaction("readwrite", (store) => { store.delete(key); });
	},
	/**
	 * All autosaves, ordered by key.
	 * @returns {Promise<[string, Blob][]>}
	 */
	entries: async () => {
		/** @type {IDBValidKey[]} */
		let keys = [];
		/** @type {Blob[]} */
		let blobs = [];
		await autosave_transaction("readonly", (store) => {
			const keys_request = store.getAllKeys();
			const values_request = store.getAll();
			keys_request.onsuccess = () => { keys = keys_request.result; };
			values_request.onsuccess = () => { blobs = values_request.result; };
		});
		return keys.map((key, i) => [String(key), blobs[i]]);
	},
};

export { autosave_store, localStore };

