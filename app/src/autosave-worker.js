// @ts-nocheck
// Autosave off the main thread (D-035 amendment, Q46).
// Gets a snapshot of the picture (an ImageBitmap, a copy on the GPU), checks
// that it is not blank and encodes it as PNG: the two full-picture readbacks
// that froze the main thread for ~190 ms on a 3000x2000 picture.
// In: { id, bitmap, threshold }. Out: { id, blob } (null = blank) or { id, error }.

self.onmessage = async ({ data: { id, bitmap, threshold } }) => {
	try {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const ctx = canvas.getContext("2d");
		ctx.drawImage(bitmap, 0, 0);
		bitmap.close();
		// Same test as upstream's blank check: any channel above the threshold
		// (1 tolerates Brave's farbling noise). -1: never blank, so nothing is read (75 ms at 3000x2000).
		let blank = threshold >= 0;
		if (blank) {
			const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
			for (let i = 0; i < data.length; i++) {
				if (data[i] > threshold) {
					blank = false;
					break;
				}
			}
		}
		const blob = blank ? null : await canvas.convertToBlob({ type: "image/png" });
		self.postMessage({ id, blob });
	} catch (error) {
		self.postMessage({ id, error: String(error) });
	}
};
