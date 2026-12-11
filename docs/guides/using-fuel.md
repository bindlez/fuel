# Using Fuel

Fuel is a local-first calorie and training tracker. It is designed for the ordinary
question a food diary has to answer every day: **what is left, and what should I eat next?**
Everything below runs on your device. There is no account, no sync service and no analytics.

If you only read one section, read [A day with Fuel](#a-day-with-fuel). The rest is a
reference for the parts you use less often.

> **Demo data is optional.** The first-run sheet can load a sample day so you can explore the
> interface before entering your own numbers. Settings also has **Load sample day** later.

---

## Contents

- [Install it](#install-it)
- [First run](#first-run)
- [The screens](#the-screens)
- [A day with Fuel](#a-day-with-fuel)
- [Logging food](#logging-food)
- [Portions, custom foods and barcodes](#portions-custom-foods-and-barcodes)
- [Recipes, plates and repeat logging](#recipes-plates-and-repeat-logging)
- [Planning a week](#planning-a-week)
- [Training](#training)
- [Progress](#progress)
- [Settings and targets](#settings-and-targets)
- [The food coach](#the-food-coach)
- [Data, backups and privacy](#data-backups-and-privacy)
- [Keyboard and accessibility](#keyboard-and-accessibility)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)

---

## Install it

Fuel is a Progressive Web App (PWA). It installs from the browser, runs full screen and
opens from its own cache after the first visit. There is no App Store or Play Store step.

### Android / Chrome

1. Open the live app or your own deployed copy in Chrome.
2. Use the browser menu (**⋮**) and choose **Add to Home screen** / **Install app**.
3. Chrome may offer its own install prompt; accept it if you want the standalone icon.

### iPhone / iPad / Safari

1. Open the app in Safari.
2. Tap **Share**.
3. Choose **Add to Home Screen**, then **Add**.

### Desktop

Chrome, Edge and other Chromium browsers can install the app from the address bar or the
browser menu. Firefox can use it as a normal tab; installation is optional.

Once installed, the app starts from its cached shell. You can put the phone in airplane mode
after the first successful load and all the core screens still open. The first camera scan in
a browser without `BarcodeDetector` downloads the optional decoder once.

---

## First run

The first-run sheet asks only for the details needed to calculate a starting target:

- **Sex** and **age** — used by the Mifflin–St Jeor equation.
- **Height** and **weight** — metric or imperial.
- **Activity level** — from mostly sitting to very active.
- **Goal** — lose fat, maintain, or build muscle.
- **Rate** — how fast you want to gain or lose, within sensible bounds.

You can load a **sample day** instead of entering details, or skip onboarding and fill in the
profile later. The target is a starting point. It is not a prescription, and it will move
when your profile or logged weight changes.

The app also asks the browser for persistent storage. This is a request, not a guarantee;
keep JSON backups for anything you would hate to lose.

---

## The screens

Fuel has five routes. On a phone they live in the bottom tab bar; on a wide screen they move
to the left rail.

| Screen | The question it answers |
| --- | --- |
| **Today** | What is left today, and what should I log next? |
| **Plan** | What am I going to eat this week? |
| **Train** | What did I lift or run, and what is next? |
| **Progress** | Is the week working, and what should I change? |
| **Settings** | What are my targets, rules, data and app preferences? |

**Today** is the only screen loaded eagerly. The others load when you first open them and are
then kept in the app's cache. The first tap on a route can be a fraction slower; after that it
is local.

---

## A day with Fuel

A typical day looks like this:

1. **Open Today.** The ring shows calories left. `FOOD` is what you have logged, `TARGET` is
   the daily budget, and `TRAINING` is the exercise credit. The line underneath spells out
   the arithmetic: target + training − food.
2. **Log breakfast.** Use the meal's **Add to Breakfast** control, search for a food, choose a
   portion and add it. The ring and macro bars move immediately.
3. **Check the coach.** **What fits?** offers up to three realistic servings that fit the
   remaining budget and the current meal share. They are suggestions, not a target change.
4. **Drink water.** Use **+250 ml** or **+500 ml** in **Daily habits**. The bar is a log, not
   a reminder; it does not nag you.
5. **Train.** Add cardio from Today or open **Train** for a strength session. Training credit
   appears in the budget only if **Credit exercise** is enabled in Settings.
6. **Close the day.** Add a short **Note** if you want context for later. The note is saved
   with the diary and included in JSON and CSV exports.
7. **Review on Sunday or Monday.** Progress shows the last completed Monday–Sunday week and
   offers one change. Accept it, dismiss it, or change your mind later.

You do not have to use every card every day. A food diary that is quick to abandon is worse
than one with fewer features.

---

## Logging food

### Search

Open the food sheet from a meal, the desktop **Log food** button, or `Cmd/Ctrl-K`. Type what
you ate. The search is local and tolerates:

- partial words (`ana` finds **Banana**),
- common typos (`chikn` finds **Chicken**),
- synonyms and regional spellings (`yoghurt`, `coke`),
- household portions (`1 medium`, `1 breast`, `1 cup`).

Results show the food, its default portion, protein and calories. The `+` button adds it to
the selected meal. Use the **Breakfast / Lunch / Dinner / Snacks** chips to change the target
meal without closing the sheet.

### Quick calories

**Quick add** is for a meal you cannot or do not want to break down: a restaurant dish, a
label with only calories, or a one-off. Enter a name and calories; optional protein,
carbohydrate, fat and fibre make the macro averages more useful. The entry is stored like any
other and can be edited later.

### Editing a logged entry

Tap a logged food row to reopen its portion sheet. You can change the portion, move the entry
to another meal, or delete it. Deletions are undoable from the toast. Editing an entry does
not rewrite older entries: nutrition is snapshotted when the food is logged.

### Favourites, recents and usual foods

The food sheet remembers what you log and the portion you used. **Recently logged** is one
tap away. Today's **Usual breakfast** strip shows the foods you repeat for that meal, at their
remembered portions. Logging one is a single tap with Undo.

### Multi-select

In the recent list you can select several foods and add them together. They keep the
nutrition snapshot they had when you added them, and the whole batch is one undoable action.

---

## Portions, custom foods and barcodes

### Portions

Every food has a default household portion and a per-100 g basis. The portion sheet lets you
switch between:

- the household portion (for example, one medium banana),
- grams,
- ounces, if you use imperial units.

The calories and macros scale linearly. The sheet remembers the last portion you used for
that food, so the next log is faster. You can always type an exact gram weight.

### Custom foods

Use **New custom food** when a label does not match the starter table. Enter per-serving or
per-100 g values; Fuel converts between them and keeps the result on the device. Custom foods
appear in search, can be used in recipes and plates, and are included in JSON backups.

The custom-food editor can also store sodium, total sugars and saturated fat when the label
has them. Unknown values stay unknown; they are never treated as zero.

### Barcodes

The scanner supports three paths:

1. **Native BarcodeDetector** in a supporting browser. This is the fastest path.
2. **Bundled ZXing decoder** for browsers without the native detector. It is loaded lazily
   on the first scan and is not part of the offline install until then.
3. **Typed digits** when the camera is unavailable or permission is denied.

Fuel does **not** look codes up in a product catalog. The first time you scan a code, you
choose one of your foods, custom foods or recipes to link it to. After that, the next scan
opens its portion sheet directly. Links are stored locally, included in JSON backups, and
never uploaded.

If the camera cannot start, use **Scan → Enter digits**. If a code is unknown, the sheet says
so and offers the same linking flow. A wrong checksum is rejected before any lookup.

---

## Recipes, plates and repeat logging

### Recipes

A recipe is a named list of ingredients and a serving count. Fuel derives nutrition per
serving from the ingredients, so you never add macros by hand. Recipes can be:

- created from **Plan → New recipe** or from the food sheet's **New recipe**,
- logged from a meal in one tap,
- planned across a week,
- used in the shopping list.

Editing a recipe changes future portions; entries already logged keep the snapshot they had.
An imported recipe with a missing ingredient is marked **Needs repair** rather than silently
losing a row.

### Plates

A plate is a saved combination of foods or a whole day, stored with the nutrition it had when
you saved it. Use a plate when the meal is stable and you do not want to re-add every row.
Saving a breakfast as a plate and logging it into lunch is a two-tap operation. Plate logs
are undoable.

### Repeat and copy

- **Repeat breakfast / lunch / dinner / snacks** copies a meal from another date into the
  same meal on the current date.
- **Copy day** copies every food entry from one date to another.
- **Duplicate** on a single row copies that row in place.

All three append rows; none overwrite what is already there. Every action has an Undo. The
copied row keeps the nutrition snapshot from the original.

---

## Planning a week

**Plan** is a seven-day strip of recipe-based meals. It is intentionally recipe-first: the
shopping list can only be exact if the planned meal is a recipe with known ingredients.

1. Choose a day in the strip.
2. Add a recipe to breakfast, lunch, dinner or snacks.
3. Set servings. The plan stores the recipe and the serving count, not copied macros.
4. Open **Shopping list** to see every ingredient in the week, aggregated and scaled.
5. Use **Log day** to append the planned meals to Today.

A planned meal can be removed or changed. If a recipe is deleted, dangling plan rows are
cleaned up rather than left pointing at nothing. Single foods are logged directly, not
planned.

---

## Training

**Train** combines cardio and strength. Both contribute to the day's training credit when
**Credit exercise** is on in Settings.

### Cardio

Add an activity, duration and (where relevant) intensity. Fuel uses the MET formula
`kcal = MET × 3.5 × kg / 200 × minutes` and snapshots the burn when you save. Common
activities are in a local MET table; walking, running, cycling and swimming are the usual
starting points.

### Strength

The strength builder has a 26-exercise library, sets, reps and load. Every exercise carries
its equipment. **Plates & warm-up** appears only for barbell exercises. Dumbbell loads are
labelled **kg total** and use the total weight in your hands; two 20 kg dumbbells are 40 kg.
Bodyweight exercises use **added kg**; leave 0 when you add no load. Cable and machine moves
use the stack load and have no plate panel. A custom move hides the plate panel until its
name matches a library exercise.

A session records:

- exercise names,
- each set's reps and kilograms,
- session minutes,
- total volume,
- estimated burn.

**Repeat last workout** opens a new session on today's date with the same exercises and sets.
**Rest** starts a countdown that survives tab changes and reloads; it can run without sound or
vibration. Personal bests use the Epley estimate (`kg × (1 + reps/30)`) from the top set, with
a single rep returned as the weight itself. History uses the best estimate from any set in the
session, so the two numbers can differ.

To see one lift move, tap it in **Personal bests**, or tap **Lift history** in the Strength card
and choose any logged exercise. The history shows the last 10 sessions. Each row has the top
set (the heaviest completed set), the best estimated 1RM in that session, and the exercise's
volume. The summary compares the oldest and newest weighted sessions in that window and draws
a small trend line. Bodyweight moves appear too; they have no load estimate or volume.

### Editing and deleting

Open a saved session from Train to edit or delete it. Deleting a strength session removes its
training burn from the relevant day; food entries are not affected.

To edit a routine, open it from Train. You can change its exercises, order and target sets.
The routine keeps its id and last-used time.

---

## Progress

Progress is available in **7 days** and **30 days** ranges. The range affects the charts and
the averages, not the weekly review window: the coach always reviews the last completed
Monday–Sunday week.

### The top numbers

- **Average intake** — food only, averaged over logged days.
- **Days logged** — days with at least one food entry, and how many were within 10% of target.
- **Average protein** — against the current protein target.
- **Streak** — consecutive logged days ending today.

### Week in review

The review covers adherence, training, water and completed fasts. It is descriptive, not a
score. **One change this week** appears below it when there is enough evidence. You can choose
the change, dismiss it, or change your mind; the decision is stored so the same suggestion is
not repeated. The coach never edits a target, diary row or habit.

### Insights

Eight local rules read only your own log:

- calorie adherence,
- protein,
- fibre,
- weekend drift,
- logging consistency,
- a flat weight against intake,
- training frequency,
- resting heart rate.

Each rule states its numbers, stays silent until it has enough evidence, and runs as pure
arithmetic. There is no model and no upload.

### Energy, weight and body

The energy chart shows food-only bars against the target line. The weight card shows the trend
line and weekly rate; a single weigh-in is not enough to claim a trend. Measurements and
vitals are optional check-ins for waist, hips, chest, arm, thigh, body fat, resting heart
rate, blood pressure and sleep.

### Consistency

The ten-week grid marks days with any food entry. It is a logging-consistency view, not a
judgement about how well you ate.

### Printable report

**Weekly report** is a printable summary with dates, adherence, training, weight change and
notes. **Print** opens the browser's print dialog; Fuel does not generate a PDF on a server.
The report is also readable on screen.

### Maintenance estimate

The maintenance estimate appears only after at least 10 logged days and two weigh-ins spanning
a week in the last 28 days. It is average intake minus the energy implied by the weight trend,
shown with the caveat that weight moves for reasons no app can see.

---

## Settings and targets

### Profile and daily target

Settings shows the inputs and the calculated target side by side:

- resting energy (Mifflin–St Jeor),
- maintenance estimate,
- goal and rate,
- BMI and its range,
- protein, carbohydrate, fat and fibre targets,
- the activity factor and protein basis used.

**Manual** lets you set the calorie target yourself. Manual targets still show the calculated
context, so you can see what you are overriding. The intake floors (1,500 kcal male,
1,200 kcal female) are enforced for calculated targets and flagged for manual ones.

### Habits and budget

- **Water goal** in litres.
- **Fasting goal** in hours (16:8 or 18:6).
- **Net carbs** subtracts fibre from carbohydrate.
- **Credit exercise** adds training burn to the calorie budget.
- **Meal split** edits the share of the daily budget for each meal (default 25/30/35/10).
- **Weekly budget** adds a rolling seven-day balance. The window is capped at one week, so a
  deficit cannot be carried forward indefinitely.

### Appearance and units

**System / Dark / Light** changes the palette. System follows the operating system. Metric and
imperial units can be switched independently of the stored data, because weights are stored
in kilograms and converted for display.

### Data safety

- **Export JSON** — full backup, including foods, recipes, plates, plan, barcodes, settings and
  logged history. This is the manual fallback and works in every browser.
- **Automatic backup** — choose a folder once. After a change, Fuel writes or replaces a dated
  JSON file (`fuel-YYYY-MM-DD.json`) in that folder. It keeps one file per day and does not
  upload the file. The folder handle stays in this browser. If the browser cannot write a
  folder or access needs a reconnect, use **Export JSON**. The file is a full, readable JSON
  copy; use a folder whose other software you trust.
- **Export CSV** — one journal for food, weight, water, measurements, vitals, notes, strength,
  cardio and fasts. Useful for a spreadsheet or a clinician.
- **Import backup** — replace or merge. Merge adds new records, keeps the newest copy of a
  conflicting id and does not duplicate. Malformed files are rejected before writing.
- **Load sample day** — adds demo content for exploring the UI.
- **Erase entries** — removes diary history after confirmation. Read the confirmation; it is
  deliberately specific about what is removed.

The app reports how much storage it uses and asks the browser for persistent storage. That
does not replace a backup. Automatic folder backup is optional; the manual JSON export is
the fallback when folder access is unavailable or stops working.

---

## The food coach

The coach is optional. In Settings, choose a diet rule (none, vegetarian, vegan or
pescatarian) and any of nine allergens to exclude. You can also mark a medical caution; this
blocks suggestions rather than trying to work around a condition.

**What fits?** then offers up to three realistic servings that:

- fit the remaining calorie budget for the current meal,
- pass every active diet and allergen rule,
- come from a food or recipe whose ingredients are complete and confirmed.

The rules are fail-closed. Unknown ingredients, “may contain” labels, unchecked imported
recipes and plates built from them never become suggestions. Legacy recipes can be audited
with **Coach check**, which lists every ingredient and lets you tag an unknown food locally
before confirming. A safety gate blocks under-18s, medical-caution profiles, underweight
fat-loss goals and targets below the intake floor.

The coach is a suggestion tool, not medical advice. It never changes your target or diary.
See [Privacy](#data-backups-and-privacy) for what is and is not included in backups.

---

## Data, backups and privacy

Fuel stores the diary in **IndexedDB**, with a synchronous **localStorage mirror** for fast
starts and crash recovery. The app makes no API calls for normal use. The only network
requests are loading the app and, on first scanner use in a browser without a native detector,
the bundled decoder chunk. Neither uploads camera frames or diary data.

Automatic backup is a folder you choose in Settings. The browser keeps that folder handle in
IndexedDB, and Fuel writes the same JSON backup shape there after a change. The file is
written on this device only; it is not uploaded. A browser restart can ask you to reconnect
the folder. If automatic backup is off or cannot write, **Export JSON** is the manual fallback.

What is included in JSON:

- entries, workouts, strength sessions, weights, water, fasts,
- measurements, vitals, notes, plan, plates, recipes,
- custom foods, barcodes, favourites, portions,
- profile, targets and settings.

What is deliberately **not** included:

- coach restrictions, local ingredient tags, recipe coach confirmations and the
  medical-caution flag,
- weekly review decisions,
- any data that is not part of the diary.

The CSV journal also omits those coach fields. If you move a backup to another device, the
diary follows; the coach rules are re-entered locally. An imported recipe starts unconfirmed
until you check its ingredient list again.

### Clearing data

Clearing site data or using **Erase entries** deletes the local diary. There is no server copy
to restore. Export first if the data matters. Files already written to an automatic backup
folder stay there; clearing site data only removes this browser's copy and folder access.

---

## Keyboard and accessibility

- `Cmd/Ctrl-K` opens the food sheet from anywhere.
- `Escape` closes a sheet or dialog.
- `Tab` / `Shift-Tab` move through focusable controls; native dialogs trap focus.
- The skip link at the start of the page jumps to the main content.
- The layout is checked at 320 px and at desktop widths. The palette follows the system
  preference by default.

The app uses semantic buttons, labels, a live region for toasts and reduced-motion-friendly
CSS. Screen-reader traversal has not been exhaustively tested on every platform; if you rely
on one, try the main flows and report what is missing.

---

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| **“A new version of Fuel is ready”** | Close any other Fuel tabs, then choose **Reload**. The app will not swap the worker while another tab may still need old chunks. |
| **The update says “Close other Fuel tabs, then retry”** | Close the other windows and choose **Retry**. One tab is enough; do not force-quit the app. |
| **The app will not open offline** | It needs one successful online load first. Reconnect, open it, then try again. Installed PWAs cache the shell; a private window may not. |
| **Camera does not start** | Check the browser's camera permission for the site. Use **Scan → Enter digits**, or **Quick add**. The typed path does not need a camera. |
| **A barcode is not found** | Fuel only knows codes you linked. Choose a food/custom food/recipe to link, then scan again. |
| **Search misses a food** | Try a shorter word, a synonym, or a common misspelling. If the food is branded or unusual, create a custom food. |
| **Import fails** | Use a JSON file exported by Fuel, not a CSV. Very large files are rejected by a size ceiling; split the history or contact the maintainer with the error. |
| **Targets look wrong** | Check profile weight, height, age, activity and goal. A logged weigh-in changes the target; the Settings context shows which inputs were used. |
| **The weekly rate says “not enough data”** | Two weigh-ins spanning at least a week are required. Daily weight is noisy; the app refuses to invent a trend from one point. |
| **Printing is blank** | Use the **Print** button in the weekly report card and choose a paper size in the browser dialog. The report is designed for paper; other cards are hidden when printing. |
| **I cleared site data** | There is no server copy. Restore the last JSON export through **Settings → Import backup**. |

---

## Known limits

- The starter food table is 448 curated whole foods, not a branded catalog. Custom foods are
  the local answer for labels.
- There is no cloud sync or multi-device account. JSON export/import is the bridge.
- Meal planning is recipe-based; arbitrary single foods are logged directly.
- Sodium, sugars and saturated fat cover 337 of the 448 starter foods and custom foods where
  you enter them. Unknown is shown as unknown, never zero.
- Strength is sets, reps and load; there is no periodised programme builder or exercise media.
- Vitals are manual; there is no wearable or HealthKit sync.
- The food coach is deliberately conservative and is not medical advice.
- Fuel is a PWA, not a native binary. Install works from Chrome and Safari; there is no App
  Store or Play Store wrapper.
- Imported or v1 weigh-ins have no saved pre-history baseline. Deleting the only such weigh-in
  keeps the profile weight and says so in the confirmation.

The [README](../../README.md) has the measured performance numbers and the full architecture.
For the build story, see [How Fuel was built](how-fuel-was-built.md).
