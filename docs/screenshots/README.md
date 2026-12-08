# Screenshot notes

These are real captures of the production build, made in Chromium against a local preview.
They are not mockups. They were seeded with a synthetic demo week (food entries, training,
weigh-ins, measurements and a two-recipe plan) so the charts and review cards have content.

## Capture setup

- **Desktop:** 1280 × 720 viewport, final image 1280 × 672.
- **Phone:** 390 × 892 viewport, final image 390 × 672.
- A temporary capture-only rule added `#app { padding-top: 48px }` so the local browser's
  top-left `Freebuff` badge fell outside the product. The top 48 px were cropped afterwards.
- Page scrollbars were hidden and mobile screenshots were cropped to the 390 px content width.
- The food-search sheet was captured after hiding the page behind the modal and giving the
  dialog a temporary 48 px top inset, then cropping the same strip.

None of those capture rules ship in `src/styles.css`; they only make the browser chrome and
the demo badge disappear from the image.

## Files

| File | Screen |
| --- | --- |
| `today-desktop.png` | Today, dark, desktop rail |
| `today-mobile.png` | Today, dark, phone |
| `plan-mobile.png` | Plan with two recipes; the shopping-list header is visible below |
| `train-mobile.png` | Train with weekly volume and next session |
| `progress-mobile.png` | Progress with week review and insights |
| `settings-mobile.png` | Settings targets, version 2.1.2 |
| `food-search-mobile.png` | Food search sheet, `chicken` query |
| `today-light-mobile.png` | Today, light palette, phone |
| `today-light-desktop.png` | Today, light palette, desktop rail |

The light images were recaptured after the AA contrast fix for the light lime and dim tokens.

## Regenerating

Start the app with `npm run build` then `npm run preview`, open the local preview in a
Chromium-based browser, seed a demo week, and repeat the viewport/crop steps above. The
screenshots are documentation artifacts; the source of truth is the app, not the image.
