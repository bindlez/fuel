# Changelog

Fuel uses a user-visible version in `package.json` and `src/lib/version.ts`. The service-worker
cache name is derived from the build, so every deploy gets its own cache without a manual bump.

This changelog starts at 2.1.1; earlier tags are available in git history.

## 2.3.0 — 2026-12-11

A training-control and data-safety release. The stored data shape does not change; existing
exports and local diaries remain compatible. The exercise library now records equipment,
which changes the strength form and volume maths but not the saved session records.

### Added

- **Edit saved training.** Open a saved workout from Train to change its date, minutes,
  exercises, sets or order. The edit replaces that workout and keeps its id and saved order;
  its burn changes only when the minutes change. Open a routine to change its exercises,
  order and target sets; its id and last-used time stay the same.
- **Automatic local backup.** Choose a backup folder once in Settings → Data. After a change,
  Fuel writes or replaces a dated JSON file (`fuel-YYYY-MM-DD.json`) in that folder, keeping
  one file per day. The folder handle stays in this browser and the file is never uploaded.
  If folder access is unavailable or needs a reconnect, **Export JSON** remains the manual
  fallback. Coach-only fields (including custom-food tags and recipe confirmations) are omitted
  from the portable JSON, so an imported recipe starts unconfirmed. Existing exports and local
  diaries are unchanged.
- **Equipment-aware strength logging.** Every library exercise now declares barbell,
  dumbbell, cable, machine or bodyweight equipment. **Plates & warm-up** appears only for
  barbell moves. Dumbbell fields are labelled **kg total** and use the total weight in your
  hands, so volume and 1RM stay consistent with saved loads. Bodyweight fields use
  **added kg**; cable and machine moves use the stack load. Custom moves hide the plate panel
  until their name matches the library.
- **Per-exercise history.** Tap a lift in Personal bests, or open **Lift history** in the
  Strength card, to see its last 10 sessions. Each session shows the top set, the best
  estimated 1RM and the exercise's volume, with a small trend line. A picker includes every
  logged exercise, including bodyweight moves. Imported or sample sessions with a local
  exercise id join the same lift by name. No new data is stored; the view uses saved sessions.

### Changed

- The release version is 2.3.0. The service-worker cache name is still derived from the build.
- Tests grew by 42 to 321 across 28 files, covering training edit, automatic backup,
  equipment-aware strength logging, lift history and their sheets.
- README, the user guide and the changelog describe the four new features.

## 2.2.0 — 2026-12-10

A training-depth and portability release. The data model adds saved routines; existing
exports and local diaries remain compatible. An imported backup without routines loads with
an empty routine list, and an older cached mirror falls back to the full migration path.

### Added

- **Routines.** Save any logged strength session as a named routine, then start a new session
  from it in one tap. The loads become starting targets, the session and the routine stay
  separate, the list is ordered by last use, rename leaves the targets alone, and delete is
  undoable. Routines live in the local state, the JSON backup and the merge import like
  every other record.
- **Plate calculator and warm-up ramp.** Every strength exercise has a “Plates & warm-up”
  panel. It rounds a target down to plates you can actually load, shows the per-side stack,
  the shortfall when the target cannot be matched, and a 40/60/80% ramp at 5/3/1 reps.
  Metric (20 kg bar, 1.25 kg plates), microplates and imperial (45 lb bar) are supported.
  The session store still keeps kilograms; the panel converts at the edge.
- **Routine check-in.** Progress shows each exercise in a saved routine with the final set
  from its latest session and the change in load and reps from the session before. A routine
  selector keeps several routines on one card, an exercise that was skipped compares with its
  own last session, and an unlogged exercise is shown as empty rather than as no change.
- **Weekly sets by muscle.** Progress shows last-7-day working sets and tonnage for chest,
  back, shoulders, arms, legs, glutes, core and unknown exercises, with the common 10–20
  sets-per-muscle range stated as information, not a prescription. Each set counts once for
  the exercise’s primary muscle.
- **Tracker CSV import.** Settings can import a MyFitnessPal, Cronometer or generic diary
  CSV. Quoted fields, BOM, CRLF, comma or semicolon delimiters, several date shapes, meal
  labels and unit-suffixed numbers are handled. The sheet previews rows, dates, calories and
  a rejected-row count before anything is written; imported rows become snapshot meals, never
  catalog links, and a repeated file is skipped on date, meal, name and calories. Duplicate
  items inside one file are kept.
- **Tests** grew by 55: routines (10), plate and warm-up maths (13), CSV import (14),
  weekly volume (9) and routine check-in (9).

### Changed

- README, the build story and the changelog describe routines, plate maths, routine
  check-ins, muscle volume and diary import.
- The release version is 2.2.0. The service-worker cache name is still derived from the build.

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
