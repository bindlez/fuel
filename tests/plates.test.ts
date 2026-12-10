import { describe, expect, test } from 'bun:test';
import {
  IMPERIAL_SETUP,
  METRIC_MICRO_SETUP,
  METRIC_SETUP,
  formatPlateBreakdown,
  normalizeSetup,
  plateBreakdown,
  warmupRamp,
  withMicroplates,
} from '../src/lib/plates';

describe('plate breakdown', () => {
  test('an exact total uses the largest plates first', () => {
    const result = plateBreakdown(100, METRIC_SETUP);
    expect(result.belowBar).toBe(false);
    expect(result.loadedKg).toBe(100);
    expect(result.remainderKg).toBe(0);
    expect(result.perSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 15, count: 1 },
    ]);
  });

  test('a target between increments rounds down and reports the gap', () => {
    const result = plateBreakdown(101.9, METRIC_SETUP);
    expect(result.loadedKg).toBe(100);
    expect(result.remainderKg).toBe(1.9);
    expect(result.perSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 15, count: 1 },
    ]);
  });

  test('a target below the bar is not a loadable set', () => {
    const result = plateBreakdown(15, METRIC_SETUP);
    expect(result.belowBar).toBe(true);
    expect(result.perSide).toEqual([]);
    expect(result.loadedKg).toBe(20);
  });

  test('zero, negative and non-finite targets are rejected', () => {
    for (const target of [0, -20, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = plateBreakdown(target, METRIC_SETUP);
      expect(result.belowBar).toBe(true);
      expect(result.perSide).toEqual([]);
    }
    expect(plateBreakdown(20, METRIC_SETUP).belowBar).toBe(false);
  });

  test('microplates search past a greedy dead end', () => {
    const result = plateBreakdown(23, METRIC_MICRO_SETUP);
    expect(result.loadedKg).toBe(23);
    expect(result.remainderKg).toBe(0);
    expect(result.perSide).toEqual([{ plate: 0.5, count: 3 }]);
  });

  test('microplates reach smaller jumps', () => {
    expect(plateBreakdown(101, METRIC_SETUP).remainderKg).toBe(1);
    expect(plateBreakdown(101, METRIC_MICRO_SETUP).remainderKg).toBe(0);
    expect(plateBreakdown(101, METRIC_MICRO_SETUP).loadedKg).toBe(101);
    expect(withMicroplates(METRIC_SETUP).plates).toContain(0.5);
  });

  test('imperial racks use a 45 lb bar', () => {
    const result = plateBreakdown(225, IMPERIAL_SETUP);
    expect(result.unit).toBe('lb');
    expect(result.bar).toBe(45);
    expect(result.loadedKg).toBe(225);
    expect(result.perSide).toEqual([{ plate: 45, count: 2 }]);
    expect(plateBreakdown(227, IMPERIAL_SETUP).loadedKg).toBe(225);
  });

  test('invalid setup entries are ignored', () => {
    const clean = normalizeSetup({
      unit: 'kg',
      bar: Number.NaN,
      plates: [10, 10, -5, Number.NaN, 0],
    });
    expect(clean.bar).toBe(0);
    expect(clean.plates).toEqual([10]);
  });
});

describe('warm-up ramp', () => {
  test('builds 40, 60 and 80 percent as 5, 3 and 1 reps', () => {
    const ramp = warmupRamp(100, METRIC_SETUP);
    expect(ramp.map((step) => step.weight)).toEqual([40, 60, 80]);
    expect(ramp.map((step) => step.reps)).toEqual([5, 3, 1]);
    expect(ramp[0].breakdown.perSide).toEqual([{ plate: 10, count: 1 }]);
    expect(ramp.every((step) => step.weight < 100)).toBe(true);
  });

  test('skips steps at the bar and duplicates', () => {
    expect(warmupRamp(20, METRIC_SETUP)).toEqual([]);
    expect(warmupRamp(25, METRIC_SETUP)).toEqual([]);
    const light = warmupRamp(30, METRIC_SETUP);
    expect(light.map((step) => step.weight)).toEqual([22.5]);
    // 40% and 60% both round to the same load on a single-plate rack.
    const single = { unit: 'kg' as const, bar: 20, plates: [20] };
    expect(warmupRamp(150, single).map((step) => step.weight)).toEqual([60, 100]);
  });

  test('never returns a step above the working set', () => {
    for (const top of [60, 80, 102.5, 140]) {
      for (const step of warmupRamp(top, METRIC_SETUP)) {
        expect(step.weight).toBeLessThanOrEqual(top);
      }
    }
  });
});

describe('plate text', () => {
  test('reads as a loading instruction', () => {
    expect(formatPlateBreakdown(plateBreakdown(100, METRIC_SETUP))).toBe(
      '20 kg bar + 1x25 + 1x15 per side'
    );
    expect(formatPlateBreakdown(plateBreakdown(20, METRIC_SETUP))).toBe('20 kg bar');
    expect(formatPlateBreakdown(plateBreakdown(15, METRIC_SETUP))).toBe('below bar');
    expect(formatPlateBreakdown(plateBreakdown(225, IMPERIAL_SETUP))).toBe(
      '45 lb bar + 2x45 per side'
    );
  });

  test('mentions a shortfall instead of hiding it', () => {
    expect(formatPlateBreakdown(plateBreakdown(101.9, METRIC_SETUP))).toContain('1.9 kg short');
  });
});
