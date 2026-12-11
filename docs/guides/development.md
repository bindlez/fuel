# Developing Fuel

This guide is for changing the code. It assumes you have read the
[README](../../README.md) for the product and [Using Fuel](using-fuel.md) for the behaviour.

Fuel is a static Vite app with no backend in the normal path. The interesting parts are the
data model, the pure maths, the persistence layer and the service worker. The UI is vanilla
TypeScript and one CSS file.

---

## Requirements

- **Node.js 20.19 or newer** — Vite 7 requires it. `package.json` declares the floor.
- **npm** — the checked-in lockfile is the source of truth.
- **Bun** — the test runner and benchmark runner (`npm test` and `npm run bench` call it).
  A recent Bun is enough; no Bun-specific runtime APIs are used by the app itself.
- A modern browser for development. Camera scanning needs a secure context or localhost.

No database, API key, Docker container or cloud account is required for local development.

---

## First run

```bash
npm install
npm run dev -- --host 127.0.0.1
```

Open <http://127.0.0.1:5173>. The dev server is deliberately bound to loopback.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | `tsc --noEmit` then a production build into `dist/` |
| `npm run preview` | Serve the production `dist/` locally |
| `npm test` | Bun test suite |
| `npm run bench` | Search/target/recipe benchmark with assertions |
| `npm run icons` | Regenerate the PWA PNG icons from code |

The service worker is registered only in production builds. Development never serves stale
cached chunks, which is why `npm run dev` is the normal inner loop.

---

## Project map

```
index.html                  app shell, inline boot styles, PWA meta
public/theme-init.js        pre-paint theme restore, outside the module graph
public/sw.js                offline shell (cache name replaced at build time)
src/main.ts                 boot, shell, tab routing, global actions, update handoff
src/styles.css              tokens, layout, components, light/print overrides
src/ui/routes.ts            route names, validation and intent preloads
src/ui/actions.ts           lazy sheet entry points and one-dialog guard
src/ui/dom.ts               icons, toasts, modal sheet, confirm dialog
src/ui/charts.ts            canvas charts
src/lib/store.ts            state, selectors, mutations, demo data, coach persistence
src/lib/db.ts               IndexedDB + localStorage mirror
src/lib/nutrition.ts        BMR/TDEE, macro targets, MET burn (pure)
src/lib/recipes.ts          ingredient maths and per-serving Food derivation (pure)
src/lib/search.ts           pair index, scoring, widening, edits, synonyms (pure)
src/lib/coach/*.ts          restrictions, safety, What fits, weekly review (pure)
src/data/foods.ts           448 curated foods and household portions
src/data/activities.ts      MET table
src/data/exercises.ts       strength library, volume and PRs (pure)
src/views/*.ts              Today (eager), Plan, Train, Progress, Settings (lazy)
src/ui/sheets/*.ts          food, recipe, activity, strength, weight, notes, onboarding…
tests/*.test.ts             unit, integration and built-output tests
scripts/bench.ts            benchmark and assertions
scripts/sw-version.mjs      build-derived service-worker cache name
scripts/make-icons.mjs      dependency-free PNG icon generator
```

The full data model is in the [README](../../README.md#data-model).

---

## How a render works

1. `main.ts` boots, applies the saved theme and reads the synchronous mirror.
2. `hydrateMirror()` fills the store immediately; `load()` reconciles IndexedDB just after.
3. `startUi()` paints the shell and calls `renderApp()` for the current hash route.
4. Today is imported eagerly. The other routes are dynamic imports; the nav preloads them on
   pointer/focus intent.
5. A mutation calls a store function, which updates state and notifies subscribers. `main.ts`
   re-renders the current view.
6. Persistence is debounced; `pagehide` and `visibilitychange` flush it.

There is one view render at a time. A render token prevents an older lazy import from
overwriting a newer route after a fast navigation. Charts are released before a re-render and
recreated by the new view.

### State and persistence

`src/lib/store.ts` owns the state shape and selectors. Keep derived values in pure functions
where possible:

- targets and macro maths → `nutrition.ts`,
- recipe nutrition → `recipes.ts`,
- coach rules → `coach/`,
- date keys → `date.ts`,
- trends → `trend.ts`.

`src/lib/db.ts` writes to IndexedDB and mirrors to `localStorage`. The mirror is read
synchronously at boot; IndexedDB wins only when its `savedAt` is newer. Do not add a second
storage path without a migration story.

### Sheets

Sheets are native `<dialog>` elements. Use `src/ui/actions.ts` for lazy loading and the
one-dialog guard. Every sheet must:

- close cleanly on Escape and its close button,
- restore focus to the control that opened it,
- release chart/video/interval resources synchronously,
- tolerate a missing `close` event (some embedded Chromium builds do not dispatch it).

The mobile sheet is full height with a backdrop; the desktop panel is centered. Test both.

---

## Extending the app

### Add a food

1. Add an entry to `src/data/foods.ts` with a unique `id`, per-100 g kcal/protein/carb/fat,
   fibre and any known sodium/sugar/sat-fat values.
2. Add household portions where they are meaningful.
3. Add diet/allergen tags in `src/data/foodRestrictions.ts` if the food is a plain ingredient
   with predictable tags. Do not guess: unknown is safer than a wrong tag.
4. Run `npm test`; the starter-table tests assert unique ids and portions.

### Add an activity

Add a MET entry to `src/data/activities.ts` and a test for the burn calculation if the
activity exercises a new path. Use the existing `kcal = MET × 3.5 × kg / 200 × minutes`
formula; do not special-case a duration.

### Add an exercise

Add the name and muscle group to `src/data/exercises.ts`. Volume and personal-best maths is
generic; a new exercise should not need new UI. If it needs a different load convention, add
that to the data model and tests first.

### Add a route

1. Add the name to `src/ui/routes.ts` and its preload.
2. Add the branch in `renderApp()` in `src/main.ts` with a dynamic import.
3. Add the view module under `src/views/` using the existing head/card patterns.
4. Add the nav link to the rail and tab bar in `shellMarkup()`.
5. Add the route to the tests that assert the route list; the service worker discovers chunks
   from the build manifest, so no manual cache list is needed.

### Add a sheet

1. Add an `open…` action in `src/ui/actions.ts`.
2. Keep the sheet module lazy; import it only inside the action.
3. Use `openSheet()` from `dom.ts` for focus, backdrop and cleanup.
4. Add a test for the action guard and any pure logic the sheet owns.

### Change stored data

Changing `State` is a migration, not a field addition:

1. Update the type and the default state.
2. Add a migration path for older mirrors/IndexedDB snapshots.
3. Update backup import validation and merge rules.
4. Add tests for old data, missing fields and malformed values.
5. Update the data model table in the README.

Never trust an imported backup. Validate types, bound numbers and reject before writing.

### Add CSS

- Prefer a token in `:root` and a light override in the existing light block.
- The app supports explicit `data-theme="light"` and the system preference; update **both**
  the explicit and `@media (prefers-color-scheme: light)` blocks.
- Do not hardcode a dark surface in a component. If a component must stay dark in both themes
  (the camera stage, the toast), say why in a comment.
- Check 320 px, 390 px and desktop; check focus-visible, reduced motion and print.
- A screenshot in both themes is part of the release check for a visual change.

---

## Testing

```bash
npm test
npm test -- tests/core.test.ts        # one file, if your Bun version supports the filter
npm run build                         # includes the strict type check
npm run bench
```

The suite uses Bun's test runner and happy-dom. Test files are grouped by behaviour, not by
file:

| File | Focus |
| --- | --- |
| `core.test.ts` | dates, targets, units, trends, recipes, search, import safety |
| `complete.test.ts` | v2 migration, water/fast/notes/vitals, copy, plans, strength, custom foods |
| `coach.test.ts` | coverage, fail-closed rules, safety, What fits |
| `coach-phase-two.test.ts` | weekly review, decisions, recipe rebuild |
| `insights.test.ts` | eight rules and their sample guards |
| `mirror.test.ts` | clean mirror fast path, migration, upgrade |
| `actions.test.ts` | lazy sheets, one-dialog guard, onboarding race |
| `routes.test.ts` | tab validation and no-op preloads |
| `scan.test.ts` | barcode validation, scanner fallback, media mocks |
| `backup-import.test.ts` | wrapped/bare files, malformed data, size ceiling |
| `service-worker.test.ts` | built-output shell, cache version, offline list |
| `built-output.test.ts` | built assets and service worker |
| `sites-worker.test.ts` | security headers and 404 behaviour |
| `sw-version.test.ts` | cache-name derivation |
| `shipped.test.ts` | shipped source/version consistency |
| `production-assets.test.ts` | manifest, icons and inline-script policy |

### What to test

- Pure maths and rules: direct unit tests, including bounds and “unknown”.
- Store mutations: idempotency, snapshots, undo and merge behaviour.
- Built output: the service worker manifest, cache name and asset list.
- Browser-only behaviour: a short manual pass; automation cannot replace a real camera or
  install prompt.

### What not to do

Do not weaken an assertion to make a build pass. If a test is wrong, fix the test with a
reason. Do not skip the built-output tests when changing `vite.config.ts`, `public/sw.js`,
`index.html` or the asset manifest; those are where offline bugs live.

---

## Performance budget

The current measured numbers are:

| Item | Current |
| --- | --- |
| Startup JS | 165.3 KB (53.1 KB gzip) |
| CSS | 74.0 KB (13.7 KB gzip) |
| First-screen JS + CSS | 239.3 KB (66.8 KB gzip) |
| Installed offline core | 496.8 KB (23 files) |
| Whole build | 988.5 KB |
| Lazy barcode decoder | 454 KB (117 KB gzip), not installed |

Treat these as a budget, not a target to fill. A change that adds a dependency to the eager
path needs a reason. Re-run `npm run bench` and inspect `dist/asset-manifest.json` after a
change that affects the build; the service worker cache name is derived from the assets, so a
new chunk should not require a manual version bump.

The benchmark is not a substitute for a browser measurement. If you add a chart or a new
eager module, measure the first screen in a production build, not the dev server.

---

## Deployment

### Static output

`npm run build` writes a self-contained `dist/`:

- `index.html`, `theme-init.js`, `manifest.webmanifest`, `sw.js`,
- hashed JS/CSS chunks,
- icons and the optional barcode decoder.

Serve `dist/` from any static host that supports SPA fallback and HTTPS. The app uses a
history hash (`#today`, `#plan`, …), so the server does not need special route rewrites for
the five routes; a missing file-like asset should still return a real 404, not the app shell.

### Sites

`sites.manifest.json` points at `sites.worker.js` and `./dist`, with `spa: true`. The worker
serves static assets and falls back to `index.html` for app routes, while returning 404 for a
missing file-like path. It also sets the security headers used by the live deployment. After
changing the worker or the build, deploy the new `dist/` through the Sites manifest; the
service worker cache name changes with the build.

Do not upload `node_modules`, source maps or secrets. The build output contains no API keys;
there is no server key in the app.

### GitHub

The repository's GitHub Actions workflow runs the install, build and tests on push and pull
request. Keep the lockfile in sync. Do not commit `dist/` unless the deployment process for
that host specifically requires checked-in output; the normal path is to build in CI or at
release time.

---

## Release checklist

Run this before publishing a build:

1. **Version** — bump `package.json` and `src/lib/version.ts` together. They are asserted to
   match. Tag the commit with the same version.
2. **Types** — `npm run build` must pass `tsc --noEmit`.
3. **Tests** — `npm test` must be green; note the exact count in the release notes.
4. **Bench** — `npm run bench` for the engine assertions and latency baseline.
5. **Build** — inspect the emitted sizes and the asset manifest. Confirm the barcode decoder
   is outside the install list.
6. **Routes** — open Today, Plan, Train, Progress and Settings at 320 px and desktop. Check
   dark and light, keyboard focus and no horizontal overflow.
7. **Offline** — serve `dist/`, let the worker install, stop the server, then reload every
   route and the food sheet. A deep link (`/#plan`) falls back to the cached shell; the hash
   still routes after boot.
8. **Update** — with two tabs open, confirm the update waits for the last tab and that the
   Reload button does not strand the other tab.
9. **Data** — export JSON, import it into a clean profile, merge a second file and confirm no
   duplicate ids. Exercise a malformed file and confirm refusal.
10. **Camera fallback** — type a barcode, link it to a food, scan it again. Live camera is a
    manual check on a real device.
11. **Screenshots** — capture the changed screens in both themes. A visual change is not
    verified by a type check.
12. **Deploy** — preview first, verify the built asset names, headers and a missing-asset 404,
    then publish production if that is the intent. Record the deployment receipt.

Do not mark a release verified from a successful upload alone. Open the deployed app in a
browser and check that it renders, the console is clean and the data paths still work.

---

## Debugging notes

### Service worker

- In production, a navigation goes to the network first and falls back to the cached shell. A
  hard reload does not necessarily replace an active worker; use the app's update flow or
  unregister it in DevTools → Application.
- If a deployed origin shows the browser's own network-error page while `curl` gets a 200, the
  installed worker is answering with an unusable cached shell. Unregister it in DevTools →
  Application → Service Workers and reload; the fix belongs in `public/sw.js`.
- The cache name is derived from the emitted assets and shell files. If the name is unchanged
  after a code change, the build did not change the relevant files.
- Vite preview and module imports disagree about `Vary: Origin`; the worker matches same-origin
  assets with `ignoreVary`.

### Persistence

- The synchronous mirror is `localStorage['fuel.state.v1']`; the primary copy is IndexedDB.
  If a page looks stale, compare `savedAt` on both before deleting anything.
- A killed tab may leave IndexedDB slightly behind the mirror. The boot path reconciles only
  when IndexedDB is newer.
- Do not clear site data while testing unless you have an export; there is no server copy.

### Scanner

- `BarcodeDetector` is not available everywhere. The fallback chunk is lazy and large; test
  the no-camera and permission-denied paths without a real camera.
- The manual digit path is the reliable test path in a desktop browser.

### Light theme

- Check the explicit `data-theme="light"` and the system preference. They are separate CSS
  blocks by design.
- Hardcoded dark surfaces are the usual culprit. Search for `background: #0` / `#1` and give
  the component a token or an explicit light override.
- The hero has its own gradient; changing it to `background-color` alone will leave the dark
  gradient in place. Override the full `background`.

### Print

The weekly report is the only printable surface. Other cards are hidden in `@media print`;
the browser print dialog is the PDF path. Test with a real print preview when changing layout.

---

## Code style

- TypeScript strict mode; no `any` unless the boundary genuinely requires it.
- Prefer pure functions for maths and rules; keep them out of DOM code.
- Keep route/view modules focused. A new feature that needs a new dialog belongs in
  `src/ui/sheets/`, not in a view's render function.
- Use the existing tokens and components before adding a new visual primitive.
- Comments should explain a decision or a trap, not restate the code.
- No network calls in the app path. If a feature needs one, it needs a design discussion
  about privacy, offline behaviour and the local-first promise first.

---

## Still unverified

The development host cannot verify every platform. These remain manual checks:

- live camera detection and the real ZXing decoder,
- torch and photo decoding,
- iOS Safari install and standalone launch,
- the system print dialog and paper output,
- an import through a real file picker from an externally edited file,
- screen-reader traversal,
- live deployment behaviour on a phone with a flaky connection.

Report those as unverified rather than inferring success from a desktop mock.

---

## Related

- [Using Fuel](using-fuel.md) — the user manual.
- [How Fuel was built](how-fuel-was-built.md) — the product and engineering story.
- [README](../../README.md) — features, measurements and data model.
