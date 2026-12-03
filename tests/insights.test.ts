import { describe, expect, test } from 'bun:test';
import { buildInsights, type InsightInput } from '../src/lib/insights';
import { addDays } from '../src/lib/date';

const TODAY = '2026-12-02';
const TARGET = { kcal: 2200, protein: 150, fiber: 30 };

function input(overrides: Partial<InsightInput> = {}): InsightInput {
  return {
    today: TODAY,
    entries: [],
    weights: [],
    workouts: [],
    strength: [],
    vitals: [],
    target: TARGET,
    units: 'metric',
    ...overrides,
  };
}

function loggedDays(count: number, kcal: number, p = 120, fiber = 25) {
  return Array.from({ length: count }, (_, index) => ({
    date: addDays(TODAY, -index),
    kcal,
    p,
    fiber,
  }));
}

function find(insights: ReturnType<typeof buildInsights>, id: string) {
  return insights.find((insight) => insight.id === id);
}

describe('local insights', () => {
  test('an empty log says nothing rather than guessing', () => {
    expect(buildInsights(input())).toEqual([]);
  });

  test('calorie adherence counts logged days, not calendar days', () => {
    const insights = buildInsights(input({ entries: loggedDays(6, 2200) }));
    const calories = find(insights, 'calories');
    expect(calories?.text).toBe('Within 10% of your calorie target on 6 of 6 logged days.');
    expect(calories?.tone).toBe('good');
    expect(find(buildInsights(input({ entries: loggedDays(4, 2200) })), 'calories')).toBeUndefined();
  });

  test('adherence turns amber when most logged days miss the target', () => {
    const entries = [
      ...loggedDays(2, 2200),
      ...Array.from({ length: 4 }, (_, index) => ({
        date: addDays(TODAY, -(2 + index)),
        kcal: 3000,
        p: 120,
        fiber: 25,
      })),
    ];
    const calories = find(buildInsights(input({ entries })), 'calories');
    expect(calories?.tone).toBe('watch');
  });

  test('protein reports the average and how many days reached it', () => {
    const insights = buildInsights(input({ entries: loggedDays(5, 2200, 160) }));
    const protein = find(insights, 'protein');
    expect(protein?.text).toContain('averaged 160 g against a 150 g target');
    expect(protein?.tone).toBe('good');

    const near = find(buildInsights(input({ entries: loggedDays(5, 2200, 145) })), 'protein');
    expect(near?.text).toContain('0 of 5 days reached it');

    const low = find(buildInsights(input({ entries: loggedDays(5, 2200, 100) })), 'protein');
    expect(low?.tone).toBe('watch');
  });

  test('fibre compares the average with its target', () => {
    const good = find(buildInsights(input({ entries: loggedDays(5, 2200, 120, 33) })), 'fibre');
    expect(good?.tone).toBe('good');
    const low = find(buildInsights(input({ entries: loggedDays(5, 2200, 120, 10) })), 'fibre');
    expect(low?.tone).toBe('watch');
  });

  test('weekend intake needs four weekend and six weekday days', () => {
    const weekend = ['2026-11-28', '2026-11-29', '2026-11-21', '2026-11-22'].map((date) => ({
      date,
      kcal: 2600,
      p: 120,
      fiber: 25,
    }));
    const weekdays = ['2026-11-30', '2026-12-01', '2026-11-27', '2026-11-26', '2026-11-25', '2026-11-24'].map(
      (date) => ({ date, kcal: 2000, p: 120, fiber: 25 })
    );
    const insight = find(buildInsights(input({ entries: [...weekend, ...weekdays] })), 'weekend');
    expect(insight?.text).toBe('Weekends run about 600 kcal above weekdays.');
    expect(insight?.tone).toBe('watch');

    const thin = find(buildInsights(input({ entries: [...weekend.slice(0, 3), ...weekdays] })), 'weekend');
    expect(thin).toBeUndefined();
  });

  test('consistency compares this month with the month before', () => {
    const current = Array.from({ length: 8 }, (_, index) => ({
      date: addDays(TODAY, -index),
      kcal: 2200,
      p: 120,
      fiber: 25,
    }));
    const previous = Array.from({ length: 12 }, (_, index) => ({
      date: addDays(TODAY, -28 - index),
      kcal: 2200,
      p: 120,
      fiber: 25,
    }));
    const insight = find(buildInsights(input({ entries: [...current, ...previous] })), 'consistency');
    expect(insight?.text).toBe(
      '2.0 logged days a week over the last 4 weeks, against 3.0 in the 4 weeks before.'
    );
    expect(insight?.tone).toBe('watch');

    const noHistory = find(buildInsights(input({ entries: current })), 'consistency');
    expect(noHistory).toBeUndefined();
  });

  test('a flat weight while under target is stated, not diagnosed', () => {
    const entries = loggedDays(10, 1800);
    const weights = [
      { date: '2026-11-11', kg: 80.0 },
      { date: '2026-11-18', kg: 80.2 },
      { date: '2026-11-25', kg: 79.8 },
      { date: '2026-12-02', kg: 80.0 },
    ];
    const insight = find(buildInsights(input({ entries, weights })), 'weight');
    expect(insight?.text).toBe(
      'Weight stayed within a 0.4 kg range over 3 weeks while intake averaged 400 kcal under target.'
    );
    expect(insight?.tone).toBe('info');

    const thin = weights.slice(1);
    expect(find(buildInsights(input({ entries, weights: thin })), 'weight')).toBeUndefined();

    const dropping = [
      { date: '2026-11-11', kg: 80 },
      { date: '2026-11-18', kg: 79.3 },
      { date: '2026-11-25', kg: 78.6 },
      { date: '2026-12-02', kg: 78 },
    ];
    expect(find(buildInsights(input({ entries, weights: dropping })), 'weight')).toBeUndefined();
  });

  test('training counts sessions, including a blank month', () => {
    const strength = ['2026-11-10', '2026-11-17', '2026-11-24'].map((date) => ({ date }));
    const workouts = ['2026-11-12', '2026-11-20'].map((date) => ({ date }));
    const insight = find(buildInsights(input({ strength, workouts })), 'training');
    expect(insight?.text).toBe(
      '5 sessions in the last 4 weeks — 3 strength, 2 cardio.'
    );

    const blank = find(buildInsights(input({ entries: loggedDays(3, 2200) })), 'training');
    expect(blank?.tone).toBe('watch');
    expect(blank?.text).toBe('No strength or cardio logged in the last 4 weeks.');

    // No diary either: silence, not a scolding.
    expect(find(buildInsights(input()), 'training')).toBeUndefined();
  });

  test('resting heart rate compares the latest reading with the older ones', () => {
    const vitals = [
      { date: '2026-11-05', restingHr: 60 },
      { date: '2026-11-10', restingHr: 60 },
      { date: '2026-11-15', restingHr: 60 },
      { date: '2026-11-20', restingHr: 60 },
      { date: '2026-12-02', restingHr: 54 },
    ];
    const insight = find(buildInsights(input({ vitals })), 'resting-hr');
    expect(insight?.text).toBe('Resting heart rate is 54 bpm, down 6 from your recent average.');
    expect(insight?.tone).toBe('info');

    expect(find(buildInsights(input({ vitals: vitals.slice(0, 3) })), 'resting-hr')).toBeUndefined();
    const flat = vitals.map((log) => ({ ...log, restingHr: 60 }));
    expect(find(buildInsights(input({ vitals: flat })), 'resting-hr')).toBeUndefined();
  });

  test('all rules keep a stable order', () => {
    const entries = [...loggedDays(10, 2200), ...loggedDays(10, 1800).map((day) => ({ ...day, date: addDays(day.date, -14) }))];
    const insights = buildInsights(
      input({
        entries,
        weights: [
          { date: '2026-11-11', kg: 80 },
          { date: '2026-11-18', kg: 80 },
          { date: '2026-11-25', kg: 80 },
          { date: '2026-12-02', kg: 80 },
        ],
        strength: [{ date: '2026-11-20' }],
        vitals: [
          { date: '2026-11-05', restingHr: 60 },
          { date: '2026-11-10', restingHr: 60 },
          { date: '2026-11-15', restingHr: 60 },
          { date: '2026-12-02', restingHr: 54 },
        ],
      })
    );
    expect(insights.map((insight) => insight.id)).toEqual([
      'calories',
      'protein',
      'fibre',
      'weekend',
      'weight',
      'training',
      'resting-hr',
    ]);
  });
});
