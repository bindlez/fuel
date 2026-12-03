/** Build the portable CSV journal. Kept DOM-free so it can be tested. */
import { sessionVolume } from '../data/exercises';
import { toKey } from './date';
import type { AppState } from './store';

function csvCell(value: string | number | undefined): string {
  let text = value === undefined ? '' : String(value);
  // Never let a food or session name become a spreadsheet formula when the
  // journal is opened in Excel or Sheets. Numbers keep their sign.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function journalCsv(state: AppState): string {
  const rows: (string | number | undefined)[][] = [
    [
      'type',
      'date',
      'name',
      'detail',
      'kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'fibre_g',
      'value',
      'unit',
      'sugar_g',
      'sat_fat_g',
      'sodium_mg',
    ],
  ];
  for (const entry of state.entries) {
    rows.push([
      'food',
      entry.date,
      entry.name,
      entry.meal,
      entry.kcal,
      entry.p,
      entry.c,
      entry.f,
      entry.fiber,
      entry.grams,
      entry.grams ? 'g' : '',
      entry.sugar,
      entry.satFat,
      entry.sodium,
    ]);
  }
  for (const log of state.weights) rows.push(['weight', log.date, 'Weight', '', '', '', '', '', '', log.kg, 'kg']);
  for (const log of state.water) rows.push(['water', log.date, 'Water', '', '', '', '', '', '', log.ml, 'ml']);
  for (const log of state.measurements) {
    for (const key of ['waist', 'hips', 'chest', 'arm', 'thigh'] as const) {
      if (log[key] !== undefined) rows.push(['measurement', log.date, key, '', '', '', '', '', '', log[key], 'cm']);
    }
  }
  for (const log of state.vitals) {
    if (log.bodyFat !== undefined) {
      rows.push(['vital', log.date, 'Body fat', '', '', '', '', '', '', log.bodyFat, '%']);
    }
    if (log.restingHr !== undefined) {
      rows.push(['vital', log.date, 'Resting heart rate', '', '', '', '', '', '', log.restingHr, 'bpm']);
    }
    if (log.systolic !== undefined && log.diastolic !== undefined) {
      rows.push([
        'vital',
        log.date,
        'Blood pressure',
        `${log.systolic}/${log.diastolic}`,
        '',
        '',
        '',
        '',
        '',
        `${log.systolic}/${log.diastolic}`,
        'mmHg',
      ]);
    }
    if (log.sleepHours !== undefined) {
      rows.push(['vital', log.date, 'Sleep', '', '', '', '', '', '', log.sleepHours, 'hours']);
    }
  }
  for (const note of state.notes) {
    rows.push(['note', note.date, 'Note', note.text]);
  }
  for (const session of state.strength) {
    rows.push([
      'strength',
      session.date,
      session.name,
      `${session.exercises.length} exercises · ${sessionVolume(session)} kg volume`,
      session.kcal,
      '',
      '',
      '',
      '',
      session.minutes,
      'min',
    ]);
  }
  for (const workout of state.workouts) {
    rows.push(['cardio', workout.date, workout.name, `${workout.minutes} min`, workout.kcal, '', '', '', '', workout.minutes, 'min']);
  }
  for (const fast of state.fasts) {
    if (!fast.end) continue;
    rows.push([
      'fast',
      toKey(new Date(fast.start)),
      'Fast',
      `${fast.goalHours}h goal`,
      '',
      '',
      '',
      '',
      '',
      Math.round(((fast.end - fast.start) / 3_600_000) * 10) / 10,
      'hours',
    ]);
  }
  // Rows that predate the optional nutrients are padded, so a late column can
  // never shift a weigh-in value into the sugar column.
  const width = rows[0].length;
  return rows
    .map((row) => {
      const cells: string[] = [];
      for (let i = 0; i < width; i++) cells.push(csvCell(row[i]));
      return cells.join(',');
    })
    .join('\n');
}
