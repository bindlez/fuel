# Screenshot notes

These are real captures of the production build, made in Chromium against a local preview.
They are not mockups. They were seeded with a synthetic demo week (food entries, training,
weigh-ins, measurements and a two-recipe plan) so the charts and review cards have content.

## Capture setup

- **Desktop:** 1280 px wide. Final height is 716 px after the 48 px strip and a clean card
  crop; earlier viewport-only captures were 672 px.
- **Phone:** 390 px wide. Final heights range from 672 to 995 px, depending on how much of
  the page the screen needs; the wide table above scales them to the same column width.
- The browser capture tool returns 1280 × 720 images. For pages taller than that, a second
  frame was taken after a known scroll and stitched at the matching page offset, then cropped
  at a card boundary so no card is cut in half. This is why some phone images are taller than
  the browser viewport.
- A temporary capture-only rule added `#app { padding-top: 48px }` so the local browser's
  top-left `Freebuff` badge fell outside the product. The top 48 px were cropped afterwards.
- Page scrollbars were hidden, mobile screenshots were cropped to the 390 px content width,
  and the fixed `.tabbar` was hidden when it would otherwise cut through the stitched page.
  The tabbar itself is unchanged in the app.
- The food-search sheet was captured after hiding the page behind the modal and giving the
  dialog a temporary 48 px top inset, then cropping the same strip.

None of those capture rules ship in `src/styles.css`; they only make the browser chrome and
the demo badge disappear from the image.

## Files

| File | Screen |
| --- | --- |
| `today-desktop.png` | Today, dark, desktop rail |
| `today-mobile.png` | Today, dark, phone |
| `plan-mobile.png` | Plan with two recipes and the full shopping list |
| `train-mobile.png` | Train with weekly volume and next session |
| `progress-mobile.png` | Progress with week review and the full weekly change card |
| `settings-mobile.png` | Settings target and details, captured against the 2.1.3 UI |
| `food-search-mobile.png` | Food search sheet, `chicken` query |
| `today-light-mobile.png` | Today, light palette, phone |
| `today-light-desktop.png` | Today, light palette, desktop rail |

The light images were recaptured after the AA contrast fix for the light lime and dim tokens.

## Regenerating

Start the app with `npm run build` then `npm run preview`, open the local preview in a
Chromium-based browser, seed a demo week, and repeat the viewport/crop steps above. If a card
extends past the 720 px capture, scroll by a known amount, take the second frame, and stitch
at `720 − scrollTop`; then crop at `card.bottom + 8` so the next card stays out of frame. The
screenshots are documentation artifacts; the source of truth is the app, not the image.
