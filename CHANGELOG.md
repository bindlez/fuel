# Changelog

Fuel uses a user-visible version in `package.json` and `src/lib/version.ts`. The service-worker
cache name is derived from the build, so every deploy gets its own cache without a manual bump.

This changelog starts at 2.1.1; earlier tags are available in git history.

## 2.1.4 — 2026-12-08

This release fixes the deployed site loading for returning visitors. No data model changes;
existing exports and local diaries remain compatible.

### Fixed

- **The hosted app no longer strands returning visitors on a dead build.** The service worker
  precached the shell at `/index.html`, which the host answers with a 307 to `/`. A redirected
  response can neither be precached (`Cache.addAll` rejects it, failing the install) nor answer
  a navigation (the browser fails it with `net::ERR_FAILED`), so anyone who had visited before
  got the browser's own error page, and the worker could never be replaced. The shell is now
  cached at `/` and the install fails closed unless it holds a shell the browser can serve.
- The host worker serves `/index.html` as a plain 200 instead of the 307.
- Navigations are network-first with the cached shell as the fallback, so a returning visitor
  always receives the current build rather than being pinned to chunk names a later deploy no
  longer serves.
- An offline navigation with no usable shell gets a small branded offline page instead of the
  browser's network-error screen.
- A service worker that fails to register is now reported in the console once, instead of
  failing silently.
- The storage-persistence request no longer runs at boot ahead of the offline install, where
  it could delay the precache by tens of seconds.

### Changed

- Tests grew to 224 across 16 files, including the redirected-shell and navigation cases.
- README, the build story and the development guide describe the new caching policy.

## 2.1.3 — 2026-12-08

### Changed

- The first-run coach card now also promises “up to three realistic servings”, matching the
  active card, setup sheet, Settings and guides.
- The screenshot tour is recropped at complete card boundaries: Plan includes its shopping
  list, Progress includes the full weekly change, and Today no longer clips the next card.
- README wording now describes the light theme as a token set with explicit surface overrides
  and limits the network claim to third-party traffic; the user guide's coach bullets agree
  with their plural subject.

## 2.1.2 — 2026-12-08

A documentation and visual-polish release. No data model changes; existing exports and
local diaries remain compatible.

### Fixed

- The light theme now keeps its headline surfaces readable. The Today hero, desktop rail,
  week-in-review and measurement tiles, target preview, strength blocks, weight/portion
  fields and coach callouts had hardcoded dark backgrounds under dark ink. They now use the
  light surface tokens, with the same layout and the existing dark palette unchanged.
- The light-theme hero keeps its gradient instead of inheriting a dark image over a light
  `background-color`.

### Added

- A screenshot set captured from the production build: Today on desktop and phone, Plan,
  Train, Progress, Settings, food search, and the light palette on both phone and desktop.
- An in-depth README with the screenshot tour, a table of contents, a build-story section,
  FAQ, guides and measured performance numbers.
- [Using Fuel](docs/guides/using-fuel.md) — a complete user manual.
- [How Fuel was built](docs/guides/how-fuel-was-built.md) — the long-form engineering story.
- [Developing Fuel](docs/guides/development.md) — setup, architecture, extension points,
  testing, performance budget and the release checklist.

### Changed

- The food-coach copy now says “up to three realistic servings”, matching the three rows the
  What fits? card actually renders. The setup sheet and Settings use the same wording.
- Measured build figures refreshed for the current output: 158.5 KB startup JS, 68.0 KB CSS,
  434 KB installed core and 923 KB whole build.

## 2.1.1

A hardening release around installs and updates.

### Fixed

- Multi-tab updates wait for every open Fuel window before activating the new worker, instead
  of stranding a tab that had not yet visited every lazy route.
- A failed update activation offers **Close other Fuel tabs, then retry** / **Reload anyway**
  instead of silently reloading into the old shell.
- A failed runtime cache write no longer becomes an unhandled rejection.
- The Sites worker returns a real 404 for a missing file-like asset while still serving the
  app shell for SPA routes.

### Added

- A no-JavaScript fallback in the shell.
- A single source of truth for the visible version, with the Node engine floor declared.
- Service-worker, built-output and Sites-worker tests, including cache-list order and
  `Vary: Origin` handling.
