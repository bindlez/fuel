/**
 * Sheet entry points that load on demand. Today and the app shell reference
 * these instead of importing every sheet up front, so the first screen parses
 * only what it can act on. The modules are cached by the service worker and
 * fetched from the same origin, so the interaction cost is a few milliseconds.
 */
import { toast } from './dom';

const pending = new Set<string>();
let onboardingPending = false;

function lazyOpen<T>(
  name: string,
  load: () => Promise<T>,
  open: (module: T) => void
): void {
  // One dialog at a time, and no duplicate sheet while its module is in flight.
  // A first-run onboarding sheet always wins the race with a fast tap.
  if (onboardingPending || document.querySelector('dialog[open]') || pending.has(name)) return;
  pending.add(name);
  void load()
    .then((module) => {
      if (!document.querySelector('dialog[open]')) open(module);
    })
    .catch((error) => {
      console.error('Could not load panel', error);
      toast('Could not open that panel. Try again.');
    })
    .finally(() => pending.delete(name));
}

type FoodSheetOptions = Parameters<typeof import('./sheets/food').openFoodSheet>[0];
type ActivitySheetOptions = Parameters<typeof import('./sheets/activity').openActivitySheet>[0];
type NoteSheetOptions = Parameters<typeof import('./sheets/note').openNoteSheet>[0];
type PlateSheetOptions = Parameters<typeof import('./sheets/plate').openPlateSheet>[0];
type RepeatSheetOptions = Parameters<typeof import('./sheets/repeat').openRepeatSheet>[0];
type ScanSheetOptions = Parameters<typeof import('./sheets/scan').openScanSheet>[0];
type WeightSheetOptions = Parameters<typeof import('./sheets/weight').openWeightSheet>[0];

export function openFoodSheet(options: FoodSheetOptions): void {
  lazyOpen('food', () => import('./sheets/food'), (module) => module.openFoodSheet(options));
}

export function openCoachSetupSheet(): void {
  lazyOpen('coach', () => import('./sheets/coach'), (module) => module.openCoachSetupSheet());
}

export function openActivitySheet(options: ActivitySheetOptions): void {
  lazyOpen('activity', () => import('./sheets/activity'), (module) =>
    module.openActivitySheet(options)
  );
}

export function openNoteSheet(options?: NoteSheetOptions): void {
  lazyOpen('note', () => import('./sheets/note'), (module) => module.openNoteSheet(options));
}

export function openPlateSheet(options: PlateSheetOptions): void {
  lazyOpen('plate', () => import('./sheets/plate'), (module) => module.openPlateSheet(options));
}

export function openRepeatSheet(options: RepeatSheetOptions): void {
  lazyOpen('repeat', () => import('./sheets/repeat'), (module) => module.openRepeatSheet(options));
}

export function openScanSheet(options: ScanSheetOptions): void {
  lazyOpen('scan', () => import('./sheets/scan'), (module) => module.openScanSheet(options));
}

export function openWeightSheet(options: WeightSheetOptions): void {
  lazyOpen('weight', () => import('./sheets/weight'), (module) => module.openWeightSheet(options));
}

/** Onboarding is only needed on a first launch; never keep it in the boot path. */
export function openOnboarding(): void {
  if (onboardingPending || document.querySelector('dialog[open]')) return;
  onboardingPending = true;
  void import('./sheets/onboarding')
    .then((module) => module.openOnboarding())
    .catch((error) => {
      console.error('Could not load onboarding', error);
    })
    .finally(() => {
      onboardingPending = false;
    });
}
