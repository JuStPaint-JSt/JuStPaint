// Network guard allowlist: hosts outside the app origin that pristine 1.1.0
// is KNOWN to contact during the tests. Every request to one of them is still
// aborted (nothing actually leaves the machine) and reported.
// This list must SHRINK with every removal and be EMPTY at the end of Phase 2.
// A host not listed here fails the test.
export const KNOWN_EXTERNAL_HOSTS = {
	// styles/themes/winter.css @import, Winter forced in December -> R09 + D-023 Q3
	"fonts.googleapis.com": "R09 Winter theme",
	"fonts.gstatic.com": "R09 Winter theme",
};
