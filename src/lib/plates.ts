/**
 * Barbell plate maths, kept pure. Every weight is in the setup's own unit:
 * kilograms for a metric rack, pounds for an imperial rack. The session store
 * always keeps kilograms; the sheet converts at the edge.
 */

export type PlateUnit = 'kg' | 'lb';

export interface PlateSetup {
  unit: PlateUnit;
  /** Bar weight in the setup's unit. */
  bar: number;
  /** Available plate sizes per side, in the setup's unit. */
  plates: number[];
}

export interface PlateCount {
  plate: number;
  count: number;
}

export interface PlateResult {
  perSide: PlateCount[];
  /** Total weight that can be loaded, in the setup's unit. */
  loadedKg: number;
  /** How far the requested target sits above the loaded weight. */
  remainderKg: number;
  belowBar: boolean;
  unit: PlateUnit;
  bar: number;
}

export interface WarmupStep {
  /** Working-weight fraction the step was built from. */
  percent: number;
  /** Weight the fraction asked for, before plate rounding. */
  target: number;
  /** Weight that can actually be loaded, in the setup's unit. */
  weight: number;
  reps: number;
  breakdown: PlateResult;
}

const EPSILON = 1e-9;
const MAX_PER_SIZE = 20;

export const METRIC_SETUP: PlateSetup = {
  unit: 'kg',
  bar: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25],
};

export const METRIC_MICRO_SETUP: PlateSetup = {
  unit: 'kg',
  bar: 20,
  plates: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
};

export const IMPERIAL_SETUP: PlateSetup = {
  unit: 'lb',
  bar: 45,
  plates: [45, 35, 25, 10, 5, 2.5],
};

/** A copy of the setup with microplates added, largest first. */
export function withMicroplates(setup: PlateSetup): PlateSetup {
  const extra = setup.unit === 'kg' ? 0.5 : 1.25;
  return normalizeSetup({ ...setup, plates: [...setup.plates, extra] });
}

/** Drop unusable entries and sort plates largest first. */
export function normalizeSetup(setup: PlateSetup): PlateSetup {
  const seen = new Set<number>();
  const plates: number[] = [];
  for (const plate of setup.plates) {
    if (!Number.isFinite(plate) || plate <= 0 || seen.has(plate)) continue;
    seen.add(plate);
    plates.push(plate);
  }
  plates.sort((a, b) => b - a);
  return {
    unit: setup.unit === 'lb' ? 'lb' : 'kg',
    bar: Number.isFinite(setup.bar) && setup.bar >= 0 ? setup.bar : 0,
    plates,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Load the closest total at or below the target. The greedy walk is exact for
 * standard racks because every bigger plate is a multiple of the smallest one;
 * the remainder is reported rather than silently rounded up.
 */
export function plateBreakdown(target: number, setup: PlateSetup): PlateResult {
  const clean = normalizeSetup(setup);
  if (!Number.isFinite(target) || target <= 0) {
    return {
      perSide: [],
      loadedKg: 0,
      remainderKg: 0,
      belowBar: true,
      unit: clean.unit,
      bar: clean.bar,
    };
  }
  if (target < clean.bar - EPSILON) {
    return {
      perSide: [],
      loadedKg: clean.bar,
      remainderKg: 0,
      belowBar: true,
      unit: clean.unit,
      bar: clean.bar,
    };
  }

  let remaining = (target - clean.bar) / 2;
  const perSide: PlateCount[] = [];
  for (const plate of clean.plates) {
    if (remaining + EPSILON < plate) continue;
    const wanted = Math.floor((remaining + EPSILON) / plate);
    const count = Math.min(wanted, MAX_PER_SIZE);
    if (count <= 0) continue;
    perSide.push({ plate, count });
    remaining -= plate * count;
  }

  const greedyLoaded = clean.bar + 2 * perSide.reduce((sum, item) => sum + item.plate * item.count, 0);
  const greedyShort = Math.max(0, target - greedyLoaded);
  if (greedyShort < 0.005) {
    return {
      perSide,
      loadedKg: round2(greedyLoaded),
      remainderKg: 0,
      belowBar: false,
      unit: clean.unit,
      bar: clean.bar,
    };
  }

  // Greedy is exact for the standard racks, but a microplate rack can strand a
  // cent-level target (23 kg needs 3x0.5, not 1x1.25). Search the small space
  // for a closer load before reporting a shortfall.
  const best = closestPerSide((target - clean.bar) / 2, clean.plates);
  const bestLoaded = best ? clean.bar + 2 * best.loaded : 0;
  if (!best || bestLoaded <= greedyLoaded + EPSILON) {
    return {
      perSide,
      loadedKg: round2(greedyLoaded),
      remainderKg: round2(greedyShort),
      belowBar: false,
      unit: clean.unit,
      bar: clean.bar,
    };
  }
  const loaded = clean.bar + 2 * best.loaded;
  return {
    perSide: best.counts,
    loadedKg: round2(loaded),
    remainderKg: Math.max(0, target - loaded) < 0.005 ? 0 : round2(target - loaded),
    belowBar: false,
    unit: clean.unit,
    bar: clean.bar,
  };
}

/**
 * Closest load at or below `halfTarget` using at most 20 plates per side.
 * The scale is the smallest plate, so every denomination is an integer and
 * the search is a bounded reachability pass, not a float guess.
 */
function closestPerSide(
  halfTarget: number,
  plates: number[]
): { loaded: number; counts: PlateCount[] } | null {
  if (!plates.length || !(halfTarget > 0)) return null;
  const unit = Math.min(...plates);
  if (!Number.isFinite(unit) || unit <= 0) return null;
  const limit = Math.floor(halfTarget / unit + EPSILON);
  if (limit < 1 || limit > 4_000) return null;
  const units = plates
    .map((plate) => ({ plate, units: Math.round(plate / unit) }))
    .filter((item) => item.units > 0 && Math.abs(item.units * unit - item.plate) < 1e-6);
  if (!units.length) return null;

  let reachable = new Uint8Array(limit + 1);
  reachable[0] = 1;
  const previous = new Int32Array(limit + 1).fill(-1);
  const chosen = new Float64Array(limit + 1);
  for (let layer = 0; layer < MAX_PER_SIZE; layer++) {
    const next = reachable.slice();
    for (let sum = 0; sum <= limit; sum++) {
      if (!reachable[sum]) continue;
      for (const item of units) {
        const total = sum + item.units;
        if (total > limit || next[total]) continue;
        next[total] = 1;
        previous[total] = sum;
        chosen[total] = item.plate;
      }
    }
    reachable = next;
  }

  let best = -1;
  for (let sum = limit; sum > 0; sum--) {
    if (reachable[sum]) {
      best = sum;
      break;
    }
  }
  if (best < 0) return null;

  const counts = new Map<number, number>();
  let sum = best;
  let guard = 0;
  while (sum > 0 && guard++ < MAX_PER_SIZE) {
    const plate = chosen[sum];
    const before = previous[sum];
    if (!plate || before < 0) break;
    counts.set(plate, (counts.get(plate) ?? 0) + 1);
    sum = before;
  }
  const list = [...counts]
    .map(([plate, count]) => ({ plate, count }))
    .sort((a, b) => b.plate - a.plate);
  return { loaded: best * unit, counts: list };
}

/**
 * 40%, 60% and 80% of the working weight as 5, 3 and 1 reps. Steps that land on
 * the empty bar, repeat an earlier load, or reach the top set are skipped.
 */
export function warmupRamp(top: number, setup: PlateSetup): WarmupStep[] {
  const clean = normalizeSetup(setup);
  if (!Number.isFinite(top) || top <= clean.bar) return [];
  const plan: Array<{ percent: number; reps: number }> = [
    { percent: 0.4, reps: 5 },
    { percent: 0.6, reps: 3 },
    { percent: 0.8, reps: 1 },
  ];
  const steps: WarmupStep[] = [];
  for (const item of plan) {
    const target = round2(top * item.percent);
    const breakdown = plateBreakdown(target, clean);
    if (breakdown.belowBar) continue;
    if (breakdown.loadedKg <= clean.bar + EPSILON) continue;
    if (breakdown.loadedKg >= top - EPSILON) continue;
    if (steps.some((step) => Math.abs(step.weight - breakdown.loadedKg) < EPSILON)) continue;
    steps.push({
      percent: item.percent,
      target,
      weight: breakdown.loadedKg,
      reps: item.reps,
      breakdown,
    });
  }
  return steps;
}

/** "20 kg bar + 2x20 + 1x10 per side", or "below bar". */
export function formatPlateBreakdown(result: PlateResult): string {
  if (result.belowBar) return 'below bar';
  const unit = result.unit;
  const bar = `${round2(result.bar)} ${unit} bar`;
  const parts = result.perSide.map((item) => `${item.count}x${round2(item.plate)}`);
  const base = parts.length ? `${bar} + ${parts.join(' + ')} per side` : bar;
  return result.remainderKg > 0 ? `${base} · ${round2(result.remainderKg)} ${unit} short` : base;
}
