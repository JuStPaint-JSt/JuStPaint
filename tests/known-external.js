// Network guard allowlist: hosts outside the app origin that pristine 1.1.0
// is KNOWN to contact during the tests. Every request to one of them is still
// aborted (nothing actually leaves the machine) and reported.
// This list must SHRINK with every removal and be EMPTY at the end of Phase 2.
// A host not listed here fails the test.
export const KNOWN_EXTERNAL_HOSTS = {
	// Empty since R09 (step 17): the app contacts nothing outside its origin.
};
