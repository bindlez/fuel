# Fuel

A calorie and training tracker that opens instantly, works with no signal and keeps every
byte of your data on your own device. Installable from the browser on Android and iPhone.

One build, one codebase: a PWA rather than two native binaries. That choice is what makes
it possible to be three orders of magnitude smaller than the apps it is competing with.

No account. No server. No analytics. No spinners.

## What it does

- **Daily budget** — remaining calories, eaten, target and training credit in one ring.
- **Macros** — protein, carbohydrate, fat and fibre against targets.
- **Food logging** — 128-food local database, instant search, recent and favourite foods,
  portion control in grams or ounces, one-tap add at the default serving, quick calories
  for anything with a label.
- **Recipes** — combine ingredients once and log a serving in one tap. Nutrition per serving
  is derived from the ingredients, so there are no macros to add up or type in.
- **Meals** — breakfast, lunch, dinner and snacks; edit, move or delete any entry (delete is undoable).
- **Training** — 31 activities with MET values; burn estimated from your body weight.
- **Weight** — log, trend line and weekly rate.
- **Progress** — 7- or 30-day energy bars against target, weight trend, macro averages and a
  10-week consistency grid.
- **Targets** — Mifflin–St Jeor resting energy, activity factor and goal rate, with a manual
  override. Protein 2.0 g/kg when cutting, 1.8 g/kg otherwise; fat floored at 0.7 g/kg;
  carbohydrate fills the remainder.
- **Portability** — full JSON export and import. Metric or imperial. Erase whenever you want.

## Why it is fast and light

| Decision | Effect |
| --- | --- |
| No UI framework, no virtual DOM | 98 KB JS before compression (30.3 KB gzip) |
| No webfonts, no UI images, no icon font | first paint needs no extra requests |
| In-memory state, write-behind IndexedDB | a log action never waits for disk |
| Mirror first, IndexedDB second | a warm start paints without waiting for the database |
| Prefix-bucketed search with a widening fallback | **0.007 ms** over 128 foods; **0.09 ms** over a synthetic 10,000-food index |
| Derived recipe nutrition, cached per food set | 0.0003 ms for a three-ingredient recipe |
| Canvas charts at device pixel ratio | no chart library, redraw only on resize |
| Hand-written CSS, one file | 31.6 KB before compression (6.9 KB gzip) |
| Static build + service worker | instant launch and offline use after the first visit |

Measured on the development machine with `npm run bench` (Bun 1.4, Windows):

```
Starter index (128 foods)            0.006 ms median · 0.008 ms p95
Synthetic index (10,000 foods)       0.08 ms per query
Recipe nutrition (3 ingredients)     0.0002 ms
Target calculation (Mifflin–St Jeor) 0.0001 ms
Portion scaling                      0.0000 ms
```

The index buckets every word by its first two letters, so a broad query scans a few dozen
rows instead of all of them. Thin buckets widen to one full scan, which keeps fuzzy and
mid-word matches (`ana` → banana) working. On the 10,000-food index that is about **six
times faster** than the previous linear scan; at 128 foods every query is at the timer's
resolution.

### First render

Production build, this machine, measured with the Performance API:

- **14–20 ms** on a warm start, with the service worker serving the cached shell and the
  synchronous state mirror painting before IndexedDB
- **60–105 ms** on the very first visit, including opening IndexedDB and first-run setup

The warm range spans repeated runs on this machine; the cold range spans two independent
measurements, because the first visit also pays for module parsing and browser cache warmth.
A mid-range phone will be slower, but the shape holds: the repeat launch never waits for the
database, because the mirror is read synchronously and IndexedDB reconciles a moment later
if it has anything newer.

### Size against the leaders

Store listings and install analyzers, December 2026:

| App | Size |
| --- | --- |
| MyFitnessPal, iOS App Store listing | 362.4 MB |
| MyFitnessPal, installed (Bitrise Size Analyzer) | 307.6 MB |
| Cronometer, iOS App Store listing | 164.9 MB |
| Cronometer, Android listing | 96 MB |
| **Fuel, entire production build** | **194 KB** |

The whole app — HTML, CSS, JS, four icons, manifest and service worker — is smaller than a
single screenshot from either rival. Against MyFitnessPal's installed size that is roughly
**1,600×** less storage; the compressed first load is about **38 KB**.

That is a real difference in kind, not a benchmark trick: there is no framework runtime, no
image assets in the interface and no network work at all.

## Stack

- **Vite 7 + TypeScript**, strict mode, zero runtime dependencies.
- **Vanilla DOM** with targeted re-renders. One view re-renders at a time; the search field
  lives outside the body that changes, so typing never loses focus.
- **IndexedDB** for persistence, mirrored to `localStorage` as a safety net. Saves are
  debounced and flushed on `pagehide`/`visibilitychange`. On boot the mirror paints first
  and IndexedDB replaces it only if it holds a newer snapshot.
- **Service worker**: repeat launches are served the cached shell before the network, which
  is refreshed in the background. Install precaches the hashed JS/CSS referenced by the
  shell, so the installed app opens offline even before a second controlled visit.
- **Search** is a prepared index with two-character prefix buckets. Nothing is fetched and
  nothing is fuzzy-scanned on the common path; a thin bucket widens for recall.
- **`<dialog>`** for sheets: native focus trapping and modal semantics, styled as a bottom
  sheet on phones and a panel on desktop. Cleanup is synchronous and self-healing because
  some embedded Chromium builds never dispatch the `close` event.
- **Canvas** for charts; **no** chart library.
- **Hand-rolled PNG encoder** (`scripts/make-icons.mjs`) so the app icons are generated from
  code instead of checked-in binaries.

## Run it

```bash
npm install
npm run dev -- --host 127.0.0.1   # http://127.0.0.1:5173
npm run build                     # type-check, then production build into dist/
npm test                          # 29 unit tests (Bun test runner)
npm run bench                     # engine benchmark (needs Bun)
npm run icons                     # regenerate PWA icons
```

Production output is static: serve `dist/` from any static host. The service worker is
registered only in production builds, so development never serves stale assets.

### Install on a phone

- **Android / Chrome** — menu ⋮ → *Add to Home screen*. Chrome may offer an install button
  (the app listens for `beforeinstallprompt`).
- **iPhone / iPad / Safari** — Share → *Add to Home Screen*.

Once installed it runs full screen, starts from cache and works with no connection.

## Architecture

```
index.html                 app shell, inline boot styles, PWA meta
src/main.ts                boot, shell, tab routing, global actions
src/styles.css             complete design system and responsive layout
src/views/today.ts         energy ring, macros, meals, training, weight
src/views/progress.ts      charts, KPIs, macro averages, consistency grid
src/views/settings.ts      targets, profile, export/import, install, diagnostics
src/ui/sheets/food.ts      search, portions, quick calories, entry editing
src/ui/recipe-builder.ts   inline recipe draft, ingredients, keyboard flow
src/ui/sheets/activity.ts  MET activity picker and duration
src/ui/sheets/weight.ts    weigh-in and recent history
src/ui/sheets/onboarding.ts first-run setup
src/ui/profile-form.ts     shared profile/goal editor and target summary
src/ui/charts.ts           canvas energy bars and weight line
src/ui/dom.ts              icons, toasts, modal sheet, confirm dialog
src/lib/store.ts           state, selectors, mutations, derived recipes, demo content
src/lib/db.ts              IndexedDB + localStorage persistence, sync mirror read
src/lib/nutrition.ts       BMR/TDEE, macro targets, MET burn (pure)
src/lib/recipes.ts         ingredient maths, per-serving Food derivation (pure)
src/lib/search.ts          prefix index, scoring, narrowing + widening (pure)
src/lib/date.ts            local-time date keys and labels
src/lib/format.ts          number/unit formatting
src/lib/perf.ts            real latency samples for the diagnostics panel
src/lib/install.ts         install prompt capture and standalone detection
src/lib/trend.ts           pure weight-trend maths with a two-weigh-in rule
src/data/foods.ts          curated food database, per 100 g
src/data/activities.ts     MET table
scripts/bench.ts           engine benchmark with assertions
scripts/make-icons.mjs     dependency-free PNG icon generator
tests/core.test.ts         dates, targets, units, trends, recipes, snapshots, import safety, search
```

### Data model

```ts
Entry    { id, date, meal, name, foodId?, grams?, kcal, p, c, f, fiber, at }
Workout  { id, date, name, minutes, kcal }
Weight   { date, kg }
Recipe   { id, name, servings, ingredients: [{ foodId, grams }], createdAt }
Settings { profile, manual, manualTargets }
State    { version, entries, workouts, weights, favorites, customFoods, recipes, settings, onboarded }
```

Dates are local-time `YYYY-MM-DD` keys, so "today" means the user's today. Macros are
snapshotted onto each entry when it is logged, so editing a food later never rewrites history.
Recipes store their ingredients, not copied macros: the per-100 g food and the per-serving
portion are derived on read, so every future log follows the ingredient values.

## Accuracy

- Resting energy: Mifflin–St Jeor. Activity multipliers 1.2–1.9. One kilogram of fat is
  treated as 7,700 kcal. Intake floors: 1,500 kcal (male), 1,200 kcal (female).
- Exercise: `kcal = MET × 3.5 × kg / 200 × minutes`.
- Fibre target: 14 g per 1,000 kcal.
- The food table is a curated starter set of common whole foods at per-100 g values. It is
  not a lab database and branded products are not included — use quick calories for those.
- Weight moves for reasons no app can see. Weekly averages are the signal; daily changes are noise.

## Privacy

After the app loads it makes no network requests: no APIs, analytics, fonts or third-party
scripts. The browser still fetches the app itself, and the service worker refreshes those
assets in the background. There is no account. Export is the backup; clearing site data
deletes everything.

## Known limits and next steps

- **No barcode scanning yet.** The next big database jump would be `BarcodeDetector` plus an
  open product database, cached locally.
- **No cloud sync or multi-device.** This is deliberate: the app is local-first. JSON export
  and import are the bridge until a sync layer exists.
- **128 whole foods plus your recipes.** Search uses two-character prefix buckets, so a
  much larger local table still scans a sliver; a million-row catalog would want a real
  trigram/trie index and a paged UI.
- **PWA, not a native binary.** Install works from Chrome and Safari; no App Store or Play
  Store wrapper is included. Tauri 2 or Capacitor could wrap the same build later.
- **No repeat/copy meal or multi-add.** Each entry is logged individually; the one-tap
  default serving keeps that fast, but copying yesterday's breakfast is still missing.
- **No micronutrients.** Fibre is tracked; vitamins, minerals and sodium are not.

### The AI seam (not built)

Nothing in this build is AI. Every read goes through selectors in `store.ts` and every
calculation through pure functions in `nutrition.ts`, so a small on-device model could be
added later as a consumer of the same state — reading today's log and target, writing only
suggestions — without touching the UI or the data model. That work is intentionally absent.

## Verification

- `npm run build` — TypeScript strict type-check plus production build.
- `npm test` — 27 tests / 70 assertions covering date-key arithmetic, target maths, unit
  round-trips, weight-trend rules, recipe nutrition and portions, entry-snapshot scaling,
  import sanitisation, search ranking and the prefix-bucket fallback.
- `npm run bench` — correctness assertions and latency measurements.
- Exercised in the browser preview: first-run setup; food search and one-tap logging
  (search → Enter → entry at 150 g → totals and persistence updated); the regression where
  selecting “Chicken thigh” and then typing “banana” must log Banana; a single weigh-in must
  show no fabricated trend; the full recipe flow (name, three ingredients added by search,
  grams adjusted, servings changed, live per-serving preview, save, one-tap log, search,
  category listing, delete with confirmation, logged entries preserved); in-place recipe
  editing (prefilled builder, live recalculation, entry snapshots untouched), the keyboard
  recipe flow (name → Enter → ingredient search → Enter → Ctrl+Enter save), the logged-entry
  snapshot regression (an entry stays 195 kcal after its recipe's ingredients change, and a
  doubled portion scales that snapshot to 390, not the new recipe's 89), the unsaved-draft
  guard on Cancel/Escape/X (cancel keeps the draft, discard drops it), a deleted recipe's
  entry still opening with an honest “food no longer in your library” state, “Erase entries”
  clearing the diary while keeping the recipe library, one Quick add and one New recipe in
  the empty sheet, and a production reload with the local server stopped (shell, JS and CSS
  all served from the cache); mobile 320 px and
  390 px layouts with no horizontal overflow, the sheet flush to the viewport and a 44 px
  primary action; Progress rendering (canvas painted, 70-day grid); Settings diagnostics;
  sheet cleanup, scroll unlock and focus restoration.

Not exercised end to end: service-worker offline install, iOS Safari install, import of an
externally edited file, and screen-reader traversal.
