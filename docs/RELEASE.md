# Releasing JuStPaint

How a version gets from `main` to users (D-007, D-016, D-038). Only `app/`
is ever served or deployed. Push, tags and visibility changes happen only
on the owner's explicit OK for that release.

## Every release

1. **Version** (semver, D-016):
   - `app/index.html`: `#jspaint-version` ("Version X.Y.Z");
   - `tests/smoke.spec.js`: the About test expects the same text;
   - `CHANGELOG.md`: the entry gets its date (`## X.Y.Z - YYYY-MM-DD`).
2. **Project News** (what users see, D-024): a new `<article>` at the top
   of `#news` in `app/index.html` (rules in the comment above it), with
   `data-version` = the version, its name after a dash (the GitHub release
   gets the same) and `<time datetime>` = the release date.
   Every user-visible change, one short bullet each: emoji + **bold**
   lead phrase (D-043).
   The Win98 news indicator and the Just megaphone dot show that version
   until the user opens News (D-042); nothing else to edit.
3. **The picture of the version** (D-099): a new scene in
   `scripts/news-shots.mjs`, an ordinary screenshot of what is new, then
   `node scripts/news-shots.mjs <the owner's logo> <folder> only=X.Y.Z`
   (the folder: `mkdir -p <folder>/X.Y.Z && cp -r app <folder>/X.Y.Z/`).
   **The picture in the browser's install window** (it shows the version):
   `node scripts/release-shot.mjs app <the owner's logo> install`.
   Then the **Service Worker:** `npm run sw` (the cache version is a hash of
   `app/`; any change in `app/` without it keeps users on the old
   version).
4. **Checks** - all must pass:
   ```sh
   npm run typecheck
   npm run lint
   npm run orphans
   npm test
   FUZZ=1 npx playwright test tests/fuzz.spec.js
   ```
   `tests/known-external.js` must be empty (no request leaves the origin).
5. **Size:** `du -sb app` and `find app -type f | wc -l`; note the change
   in the CHANGELOG entry if it is notable.
6. **Optimization, code review, security audit** of what changed since the
   last release: measure against it (`MEASURE.md`); `/code-review`; an audit
   that reports only confirmed problems (location, scenario, severity, fix)
   and marks the rest "needs verification". A fix gets a test that fails
   without it.
7. **Owner QA:** the release run in `docs/QA.md`; nothing left in "Open".
8. **Commit and tag** (after the owner's OK):
   ```sh
   git commit -m "chore: version X.Y.Z"
   git tag -a vX.Y.Z -m "JuStPaint X.Y.Z"
   ```
9. **Push** (after the owner's OK for this release):
   ```sh
   git push origin main
   git push origin vX.Y.Z
   ```
   The tag starts `.github/workflows/pages.yml`, which publishes `app/`
   to GitHub Pages. Pushing `main` alone publishes nothing. While the
   repository is private the workflow skips its jobs (D-041 Am. 1).
   Then make the pictures and create the GitHub release from the tag, marked
   Latest (owner, 2026-12-22):
   ```sh
   node scripts/news-shots.mjs <the owner's logo> <folder> only=X.Y.Z release=<output>
   gh release create vX.Y.Z <output>/*.webp --verify-tag \
     --title "JuStPaint X.Y.Z - <a short, nice name>" --notes-file <file>
   ```
   The same picture as in What's new, light and dark (look at the result). The
   owner's logo itself stays local (hard rule 7). The notes, without our
   internal numbers (D-xxx, Q-xx):
   - **Header:** the picture (light and dark) and four badges - version,
     date, size, telemetry. Copy it from the last release:
     `gh release view vA.B.C --json body --jq .body`;
   - **What's new**, for everyone: the version's Project News entry as it is
     (emoji, bold lead, one short sentence each);
   - **Details**, as JS Paint's releases: the CHANGELOG entry under "Just",
     "App" and "Internal", each with Added / Changed / Fixed, every point
     linked to its commits: `([⟜](https://github.com/JuStPaint-JSt/JuStPaint/commit/<sha>))`.
     Last line: what an update needs (nothing: installed copies update
     themselves) and a link to the full diff (`compare/vA.B.C...vX.Y.Z`).
10. **Check the live copy** (`https://justpaint-jst.github.io/JuStPaint/`):
   the workflow is green; Help > About Paint shows the new version; an
   installed copy gets it at the second launch after the release (the
   first launch downloads it); DevTools > Network shows no request to
   another host.

## First publication (once)

1. Search the whole history (every file and message) for personal details
   before the first push (D-038). Keep a `git bundle` of the history
   before any rewrite.
2. Done: the private repository is in an organization of its own,
   `JuStPaint-JSt/JuStPaint` (D-049 Am. 2), so the app's address will be
   `https://justpaint-jst.github.io/JuStPaint/`. **It never changes after
   the first install** (installs and autosaves belong to it), so: no other
   Pages site in this organization, no new name for it or the repository.
   And no new repository `JuStPaint` on the owner's account: it would end
   GitHub's redirect from the old links.
3. The owner checks the repository on GitHub, then makes it public
   (Settings > General > Danger Zone > Change visibility).
   Why not Pages first: on GitHub Free, Pages works only for public
   repositories.
4. Settings > Pages > Build and deployment > Source: **GitHub Actions**.
5. Settings > Environments > `github-pages` > Deployment branches and
   tags: add the tag rule `v*` (by default only the default branch may
   deploy, so a tag run would be refused).
6. Run the workflow by hand (Actions > Pages > Run workflow) on the
   latest release tag: tags pushed while private skipped Pages (D-041
   Am. 1).
7. Optional repository settings: Issues on; Wiki, Projects and
   Discussions off; Settings > Code security > Private vulnerability
   reporting on (the README's Privacy section points to it).

## Hosting your own copy

See the README ("Host your own JuStPaint, fully local"). Any static server works; serve `sw.js`
with `Cache-Control: no-cache` where possible. GitHub Pages cannot set
headers; browsers still check `sw.js` for updates without the HTTP cache.
