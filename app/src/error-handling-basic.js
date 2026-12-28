// Basic global error handling, for what goes wrong while the app starts; error-handling-enhanced.js replaces it.
/* eslint-disable no-alert */

window.onerror = (message, url, line, column) => {
	alert(/script error/i.test(String(message)) ? "Script Error: See Browser Console for Detail" :
		`Internal application error: ${message}\n\nURL: ${url}\nLine: ${line}\nColumn: ${column}`);
	return false;
};
window.onunhandledrejection = (event) => {
	alert(`Unhandled Rejection: ${event.reason}`);
};
