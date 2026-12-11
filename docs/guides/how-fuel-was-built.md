# How Fuel was built

Fuel is a local-first calorie and training tracker that fits in less space than a single
screenshot from the apps it replaces. This is the long version of how it got there: the
constraints, the decisions, the measurements, the bugs that only appeared in a real browser,
and the parts that are still unverified.

The short version is in the [README](../../README.md). The code-level map is in
[Developing Fuel](development.md).

<p align="center">
  <img src="../screenshots/today-desktop.png" alt="Fuel Today on desktop" width="100%">
</p>

---

## The brief

The starting point was not “build a calorie app”. It was a reaction to what calorie apps had
become:

- a 300 MB download for a diary,
- an account before the first entry,
- a network round trip to search for an apple,
- a dashboard that is more interested in engagement than in the next meal,
- a privacy policy that treats a food diary as advertising inventory.

The brief I gave myself was narrower:

> Build the food diary I would actually use: instant, local, legible, and small enough that
> installing it is not a decision.

That implies a different architecture from the start. The phone is not a terminal for a
server. It owns the data, the maths and the interface. The network is an optional delivery
mechanism for the first visit, not a dependency for the daily loop.

### Non-goals

These were explicit boundaries, not missing features:

- no account or cloud sync,
- no branded product catalog,
- no native wrapper or store listing,
- no AI or generated advice,
- no social feed, streaks-as-guilt or engagement mechanics.

Saying no to those kept the product small enough to finish and honest enough to explain.

---

## Principles that survived contact with the code

### 1. A number should be the loudest thing on the screen

The interface has no photography, no illustration and no icon font. The largest element on
Today is the calorie number inside the ring. The palette is near-black with one lime accent;
light mode swaps the tokens rather than the layout. Numbers use tabular figures so they do
not jitter when they change.

### 2. The common path gets the engineering budget

Search, one-tap usual foods, remembered portions and the food sheet's keyboard flow matter
more than a settings page nobody opens twice. Today is the only eager route. The expensive
optional scanner is downloaded only when someone actually scans. The common path is measured;
the rare path is allowed to be a little slower.

### 3. Local-first is a data model, not a marketing line

Every mutation is local. There is no optimistic UI waiting for a server, because there is no
server. The persistence layer has two jobs: make the next launch instant, and do not lose the
last entry when a phone kills the tab.

### 4. Explain the number

A target should show its inputs. A weekly suggestion should show the evidence. A nutrient
average should say how many entries carried the nutrient. “Unknown” is a valid value; it is
not zero. This is why the maths lives in pure functions with tests, not inside render code.

### 5. Fail closed when the data is incomplete

The food coach is the clearest example. A recipe with an unchecked ingredient does not become
a suggestion just because its calories fit. Unknown, “may contain” and incomplete data are
excluded until a human confirms the ingredients. A missing suggestion is better than a
confident wrong one.

---

## The build, in phases

There were no calendar-driven sprints. The work moved in phases, each one making the previous
phase usable before adding the next.

### Phase 1 — the arithmetic

The first code was pure TypeScript:

- local `YYYY-MM-DD` date keys,
- Mifflin–St Jeor resting energy,
- activity multipliers,
- goal rates and macro floors,
- MET exercise burn,
- weekly balance,
- weight trend maths.

No DOM and no storage. The functions were small enough to reason about and test before any
screen existed. That decision paid off later: the same functions drive Today, Progress,
Settings, the weekly review and the coach.

### Phase 2 — the daily screen

Today came next: the ring, macro bars, meal sections, water, fasting, training and weight.
The visual system was built at the same time as the markup, in one CSS file with tokens. The
first version already had the local-first persistence model; the UI never had a “loading from
server” state to design around.

The important interaction was the budget: target + training − food. Everything else on the
screen had to agree with that one number.

### Phase 3 — the food table and search

A tracker is only as good as its food entry. The starter table is 448 curated whole foods at
per-100 g values, with household portions and partial USDA micronutrients. It is deliberately
not branded: a branded catalog is a network product database with a different privacy story.

Search needed to feel instant on a phone. The solution is a prepared index with two-character
pair buckets. A query scans the few dozen rows sharing its letter pairs instead of all 448
foods. Thin buckets widen to a full scan. A zero-result query gets one bounded edit-distance
pass and a small synonym map, so `chikn`, `yoghurt` and `coke` still resolve. On the starter
table a query is about 0.008 ms; on a synthetic 10,000-food index it is about 0.12 ms.

### Phase 4 — recipes, plates and planning

Recipes store ingredients, not copied macros. The per-100 g food and the per-serving portion
are derived on read, so a recipe log always follows its ingredients. A plate is the opposite
choice: it stores the nutrition snapshot it had when saved. Both choices protect history, but
they solve different problems.

Planning is recipe-first because a shopping list can only be exact when the planned meal has
known ingredients. The plan stores a recipe and a serving count; the shopping list aggregates
and scales every ingredient in the week; logging a planned day appends the meals to Today.

### Phase 5 — training

Cardio and strength share the same daily training credit. Cardio is a MET calculation.
Strength is a session builder with a 26-exercise library, sets, reps and load, volume,
personal bests, repeat-last and a rest countdown that survives tab changes. A finished
session can become a named routine: the routine owns a copy of the exercises and target
loads, so editing or deleting the session never rewrites it. Starting a routine opens the
same builder, which keeps one code path for validation, burn calculation and save.

The rest timer was a small lesson in state ownership: a countdown that lives only in a DOM
interval breaks when the tab is hidden. It stores its end timestamp and recomputes on return.

The plate panel is pure arithmetic with a deliberate floor: it rounds down to plates that
exist and reports the shortfall instead of inventing a weight the rack cannot load. The
warm-up ramp reuses that same function, so a 40% step and the working set can never
disagree about what is loadable. Volume by muscle maps each logged set once to the
exercise’s primary group; a name fallback keeps imported or legacy sessions out of
“Other” when the id is missing.

Tracker import is a parser, not a sync. It reads the file on the device, accepts the column
shapes the big exporters use, previews the result and then writes snapshot meals. There is
no food matching and no catalog request: the imported row keeps the numbers the file had.

### Phase 6 — the coach

The coach started as a simple “what fits the calories left?” filter and became the most
constrained part of the app:

- diet classes propagate through recipes and plates,
- allergens are resolved fail-closed,
- unknown ingredients block a suggestion,
- imported recipes can be audited and tagged locally,
- a safety gate blocks profiles where a suggestion would be inappropriate,
- the weekly review offers one change from a completed week and never edits a target.

That is a lot of rule surface for a feature that shows a few candidate servings. The tests grew to match:
coverage gates, tag propagation, override strengthening, safety rules, budget tolerance,
weekly decision persistence and a property-style check that every candidate passes every
active rule.

### Phase 7 — hardening and polish

The final phase was about the unglamorous paths:

- service-worker update races,
- cache matching with `Vary: Origin`,
- imported data validation,
- no-JavaScript fallback,
- light-theme contrast,
- 320 px layouts,
- empty states,
- the difference between “not measured” and “zero”,
- an honest backup reminder.

This is where most of the product quality lives. It is also where the screenshots became a
tool: a light-theme bug that made the hero numbers invisible was obvious in a capture and
invisible in a unit test.

---

## Architecture decisions

### Vanilla TypeScript instead of a framework

A food diary is a small number of views with targeted updates. A virtual DOM is not the
bottleneck; the startup budget is. The app renders one view at a time and re-renders it when
state changes. The search field lives outside the changing body, so typing never loses focus.
There is no component runtime to download and no hydration step.

### Route and sheet splitting

Today stays eager. Plan, Train, Progress, Settings and every sheet are dynamic imports,
warmed on pointer/focus intent and cached after first use. This cut startup JavaScript from
315 KB to 165.3 KB. The first screen also got 37% fewer raw bytes.

The split was not free: the total build grew slightly from chunk overhead, and the installed
core did not halve. The README says that plainly because the honest result is more useful than
a round number.

### IndexedDB plus a synchronous mirror

Writes go to an in-memory state, then a debounced IndexedDB write, with a synchronous
`localStorage` mirror. On boot the mirror paints first and IndexedDB replaces it only if it
holds a newer snapshot. Saves flush on `pagehide` and `visibilitychange`.

The mirror is a safety net, not the primary database. It keeps a killed tab from losing the
last few seconds of work and makes a warm start independent of an asynchronous database open.
A clean mirror skips the migration pass; an older mirror migrates once and then takes the fast
path.

### One CSS file with tokens

The whole design system is one hand-written stylesheet. Dark and light are token sets; layout
and components are shared. That keeps the light theme honest: every surface is either a token
or an explicit override with a reason. The polish pass had to add overrides for surfaces that
had been hardcoded dark, which is exactly the kind of bug a second stylesheet would have hidden.

### Native `<dialog>` for sheets

Sheets use the native dialog element for focus trapping and modal semantics. On phones they
are bottom sheets; on desktop they are panels. Cleanup is synchronous and self-healing because
some embedded Chromium builds do not dispatch the `close` event reliably.

### Canvas charts, no chart library

The energy bars and weight line are drawn on a canvas at device pixel ratio and redrawn only
on resize. A chart library would cost more than the charts. The trade-off is that charts are
not interactive; the numbers are printed next to them.

### A service worker that respects open tabs

The worker precaches the shell and every core route chunk, excluding the 454 KB barcode
decoder. The difficult part is updates:

- a new worker installs its own cache and refuses to install at all unless it holds a shell
  the browser can actually serve,
- it waits for every open Fuel window to close before taking over,
- the page offers a one-tap Reload only after the new worker is active,
- a second tab that is still on old HTML cannot be stranded without its lazy chunks.

Navigations go to the network first and fall back to the cached shell. Serving the shell first
is how a returning visitor ends up pinned to chunk names a later deploy no longer serves:
every reload lands on the same dead build, and because the worker is already installed nothing
replaces it. Two details make the fallback safe. The shell is cached at `/`, never
`/index.html` — the host answers that path with a 307, and a redirected response can neither be
precached (`Cache.addAll` refuses it) nor answer a navigation (the browser fails it with
`net::ERR_FAILED`). And a navigation with no network and no usable shell gets a small offline
document rather than `Response.error()`, which would surface as the browser's own error page.

The cache match ignores `Vary: Origin`. Vite's preview sends that header, while a module import
sends an `Origin` header; without ignoring it, an offline route would miss its own precached
chunk. That bug only appears offline, which is why the offline checks are part of the release
routine rather than an afterthought.

---

## The food coach, in more detail

The coach's product promise is narrow: **up to three realistic servings that fit the remaining
budget and pass every rule.** The implementation is deliberately boring:

1. Resolve the active diet and allergen rules.
2. Build candidates from foods and confirmed recipes/plates.
3. Exclude anything unknown or “may contain” when a rule applies.
4. Filter by the remaining calorie budget and the current meal share.
5. Rank by a small, explainable preference.
6. Show up to three results, each with the numbers that justify it.

No model, no API, no randomness in the decision. The weekly review is the same idea over a
completed Monday–Sunday week: compute evidence, choose the highest-priority applicable change,
show the evidence, and store the user's decision. It never edits a target, diary row or habit.

The safety gate is intentionally conservative. Under-18s, medical-caution profiles, underweight
fat-loss goals and targets below the intake floor are blocked from suggestions. Rapid-loss or
low-target setups are marked maintenance-only. The UI says “not medical advice” because it
means it.

---

## Performance work

### What improved

- Startup JavaScript: **315 KB → 165.3 KB** (92 KB → 53.1 KB gzip).
- First-screen JS + CSS: **381 KB → 239.3 KB** (105 KB → 66.8 KB gzip).
- Search: **0.008 ms** on 448 foods, **0.12 ms** on a synthetic 10,000-food index.
- Recipe nutrition: **0.0002 ms** for three ingredients.
- Installed offline core: **496.8 KB** (23 files), including every core screen.
- Whole production build: **988.5 KB**.
- CSS: **74.0 KB** before compression, **13.7 KB** gzip.

The barcode decoder is 454 KB (117 KB gzip) and stays out of the install until the first
camera scan. That is why the installed core is smaller than the whole build, and why the
first load is larger than the installed core.

### What did not improve

Launch time was not a reliable win on the development machine. Warm `fuel-ready` samples
ranged from about 22 to 75 ms before and after route splitting, because browser and
service-worker startup is a large fixed share and only about 18 ms is app work. The split is a
byte and parse reduction, not a measured 2.5× launch speedup.

Memory did not halve either. On a 4,380-entry benchmark the JS heap stayed in the same 4–8 MB
range before and after; the entries dominate. The README says this because a benchmark that
only reports the good number is not a benchmark.

### The benchmark diary

The first-render measurements use a synthetic diary with 4,380 entries, 104 weigh-ins and 156
workouts. It is deliberately larger than a normal year so the eager path is measured under
load. The search benchmark uses the real starter table plus a generated 10,000-food index.

Run the engine benchmark with:

```bash
npm run bench
```

---

## Bugs worth remembering

### The offline route that missed its own chunk

The service worker precached chunks at install time. Vite's preview sent `Vary: Origin`; a
module import sent an `Origin` header. The cached response had no Origin, so the match missed
and the offline route failed even though the chunk was in the cache. The fix was a same-origin
cache match that ignores `Vary`. The regression test is a built-output test, not a unit test of
the worker in isolation.

### The update that reloaded too early

An update used a fixed timer before reloading. On a slow activation, the page could reload
into the old shell one more time, leaving the user one version behind. The fix waits for the
new worker to reach `activated`, with a bounded fallback that offers “Reload anyway” instead of
silently reloading into the old shell.

### The second tab that could be stranded

A new worker must not activate while another Fuel window may still need the old lazy chunks.
The worker now checks for other windows and posts `UPDATE_BLOCKED`; the page shows “Close other
Fuel tabs, then retry.” A single tab is enough for the update to proceed. This is more
complicated than a cache bump, but it is the difference between an update and a broken tab.

### The light theme with dark insets

The light tokens changed the ink but several components had hardcoded dark backgrounds. The
hero numbers, progress tiles and some form fields became unreadable. A unit test cannot see
that; a screenshot can. The fix is a set of explicit light surfaces and a screenshot check in
the release routine. It is a good example of why visual verification belongs in the process.

### The search that had to stay fast as the table grew

The pair-bucket index had to preserve mid-word matches (`ana` → banana) and widen for
abbreviations without scanning every row on the common path. The index and the fallback are
separate so the common path stays cheap. The benchmark asserts the result order, not just the
timing.

---

## Testing and release

The test suite is **321 tests / 1,845 assertions** across 28 files, using Bun's test runner
and happy-dom. It covers:

- date arithmetic and local-time keys,
- targets, macros, units and trends,
- search ranking, typo and synonym recall,
- recipe maths and portion scaling,
- snapshots, merge import and backup validation,
- water, fasting, notes, vitals and measurements,
- copy/repeat/duplicate and undo,
- barcode validation and scanner failure paths,
- plan/shopping-list maths and dangling plans,
- strength volume, personal bests and rest maths,
- routines, plate rounding, warm-up ramps, routine check-ins and weekly sets by muscle,
- in-place edits of saved workouts and routines,
- automatic backup files, folder failures and portable export parity,
- equipment-aware strength loads and per-exercise lift history,
- tracker CSV parsing and idempotent re-import,
- coach coverage, safety, fail-closed rules and weekly review,
- service-worker cache naming, built output and Sites headers.

The release pass also does things a unit test cannot:

- build the production app and run the type checker,
- serve `dist/` and exercise the main routes in a browser,
- stop the server and confirm the installed shell works offline,
- inspect the update path with two tabs,
- capture desktop and phone screenshots in both themes,
- check the Sites worker's security headers and 404 for missing assets.

GitHub Actions runs `npm ci`, the production build and the full suite on every push and pull
request. The deployment is a static `dist/` plus a small Sites worker for SPA fallback and
headers.

---

## What I would do next

These are deliberate next steps, not missing pieces that were forgotten:

1. **An optional sync layer with the same local-first guarantees.** End-to-end encrypted,
   exportable, and off by default. It would need a real key-management story, not just a
   database table.
2. **A larger local food index.** The search already handles 10,000 foods in 0.12 ms, but a
   million-row table would want a real trigram/trie index and a paged UI.
3. **A native wrapper.** Tauri 2 or Capacitor could ship the same build with a better install
   story and camera permissions, without changing the data model.
4. **More verified platforms.** Live camera detection, the real ZXing decoder, iOS install and
   screen-reader traversal remain unverified in the development host.

None of those require changing the core promise. That is the test of the architecture: the
next feature should be additive, not a reason to move the diary to a server.

---

## Lessons

- **The constraint is the product.** Local-first is not a technical detail; it decides what
  the app can promise, how it fails, and what it refuses to build.
- **Measure the disappointing result too.** Route splitting cut bytes, not launch time. Saying
  so is more useful than claiming a speedup that the data does not support.
- **The uncommon path is where trust is won.** Offline install, update handoff, import
  validation and “unknown” nutrients are not demo features. They are the difference between a
  prototype and something you trust with a year of entries.
- **Screenshots are a test.** The light-theme bug was invisible to the type checker and obvious
  in a real capture. Visual verification belongs in the release checklist.
- **A small app is a design decision, not a lack of ambition.** The goal was never to be
  feature-poor; it was to make every feature small enough to understand and fast enough to use.

---

## Related

- [Using Fuel](using-fuel.md) — the complete user manual.
- [Developing Fuel](development.md) — setup, architecture and release checklist.
- [README](../../README.md) — the product overview and measured performance.
