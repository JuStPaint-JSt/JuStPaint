// @ts-check
// The sound of the Just UI's message boxes (D-054): two soft bell notes in the
// manner of Windows 11, made here. WHY not Windows' own: it belongs to
// Microsoft and has no license for others. And a sound of our own needs no file.

/** When each note starts (s) and its pitch (Hz): E5, B5. */
const NOTES = [[0, 659.26], [0.12, 987.77]];
/** What makes it a bell: multiples of the pitch, how loud, how long they ring (s). */
const PARTIALS = [[1, 1, 0.8], [2, 0.2, 0.4], [3, 0.05, 0.2]];
const VOLUME = 0.15;

function play_message_sound() {
	const context = new AudioContext();
	try {
		// (Refused without a user gesture: it stays silent then, as msgbox.js's.)
		context.resume().catch(() => { });
		const output = context.createGain();
		output.gain.value = VOLUME;
		output.connect(context.destination);
		for (const [delay, pitch] of NOTES) {
			const start = context.currentTime + 0.02 + delay;
			for (const [multiple, level, length] of PARTIALS) {
				const tone = context.createOscillator();
				tone.frequency.value = pitch * multiple;
				const envelope = context.createGain();
				envelope.gain.setValueAtTime(0, start);
				envelope.gain.linearRampToValueAtTime(level, start + 0.01);
				envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
				tone.connect(envelope).connect(output);
				tone.start(start);
				tone.stop(start + length);
			}
		}
	} finally {
		// An open context keeps the browser's audio process running (D-048).
		setTimeout(() => { context.close(); }, 2000);
	}
}

export { play_message_sound };
