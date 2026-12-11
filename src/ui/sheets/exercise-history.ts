import { EXERCISE_BY_ID } from '../../data/exercises';
import { monthDay, todayKey } from '../../lib/date';
import {
  EXERCISE_HISTORY_LIMIT,
  exerciseHistory,
  exerciseHistoryOptions,
  exerciseHistoryTrend,
  type ExerciseHistoryOption,
  type ExerciseHistoryRow,
  type HistorySet,
} from '../../lib/exercise-history';
import { escapeHtml, kcal as fmtKcal, kg as fmtKg } from '../../lib/format';
import { strengthSorted } from '../../lib/store';
import { icon, must, openSheet } from '../dom';

function historyDate(date: string): string {
  const label = monthDay(date);
  return date.slice(0, 4) === todayKey().slice(0, 4) ? label : `${label} ${date.slice(2, 4)}`;
}

function topSetText(set: HistorySet): string {
  return set.kg > 0 ? `${fmtKg(set.kg)} kg × ${set.reps}` : `Bodyweight × ${set.reps}`;
}

function estimateText(value: number): string {
  return value > 0 ? `${fmtKg(value)} kg` : '—';
}

function volumeText(value: number): string {
  return value > 0 ? `${fmtKcal(value)} kg` : '—';
}

/** A lightweight SVG line: no canvas lifecycle and no dependency. */
function sparkline(rows: ExerciseHistoryRow[]): string {
  if (rows.length < 2) return '';
  const width = 300;
  const height = 54;
  const padX = 4;
  const padY = 7;
  const values = rows.map((row) => row.e1rm);
  const observedMin = Math.min(...values);
  const observedMax = Math.max(...values);
  // Keep a minimum 2.5 kg span. A 0.2 kg change must not fill the chart and
  // look like a breakthrough. The numeric range above the line says the scale.
  const span = Math.max(observedMax - observedMin, 2.5);
  const center = (observedMax + observedMin) / 2;
  const low = center - span / 2;
  const high = center + span / 2;
  const points = rows.map((row, index) => {
    const x = padX + (index * (width - padX * 2)) / (rows.length - 1);
    const y = padY + (1 - (row.e1rm - low) / (high - low)) * (height - padY * 2);
    return { x: x.toFixed(1), y: y.toFixed(1) };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const last = points[points.length - 1];
  const area = `${points[0].x},${height} ${line} ${last.x},${height}`;
  const range =
    observedMin === observedMax
      ? `${fmtKg(observedMax)} kg`
      : `${fmtKg(observedMin)}–${fmtKg(observedMax)} kg`;
  return `
    <div class="ex-history__chart">
      <div class="ex-history__chart-head">
        <p class="ex-history__chart-label">Best session est. 1RM trend</p>
        <span class="ex-history__range">${escapeHtml(range)}</span>
      </div>
      <svg class="ex-history__spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <polygon class="ex-history__spark-area" points="${area}" />
        <polyline class="ex-history__spark-line" points="${line}" vector-effect="non-scaling-stroke" />
        <circle class="ex-history__spark-dot" cx="${last.x}" cy="${last.y}" r="3" />
      </svg>
      <div class="ex-history__axis">
        <span>${escapeHtml(historyDate(rows[0].date))}</span>
        <span>${escapeHtml(historyDate(rows[rows.length - 1].date))}</span>
      </div>
    </div>`;
}

function trendText(rows: ExerciseHistoryRow[], trend: ReturnType<typeof exerciseHistoryTrend>): string {
  const latest = rows[0];
  if (!trend) {
    if (latest.e1rm <= 0) return 'No weighted sets in the latest session';
    const weighted = rows.filter((row) => row.e1rm > 0).length;
    return weighted <= 1 ? 'First weighted session' : 'Add another weighted session to see a trend';
  }
  if (Math.abs(trend.delta) < 0.05) return `Level over ${trend.sessions} weighted sessions`;
  return `${trend.delta > 0 ? '+' : ''}${fmtKg(trend.delta)} kg over ${trend.sessions} weighted sessions`;
}

function summaryMarkup(rows: ExerciseHistoryRow[]): string {
  const latest = rows[0];
  const trend = latest.e1rm > 0 ? exerciseHistoryTrend(rows) : null;
  const weightedRows = rows.filter((row) => row.e1rm > 0).reverse();
  const tone =
    !trend || Math.abs(trend.delta) < 0.05
      ? 'is-flat'
      : trend.delta > 0
        ? 'is-up'
        : 'is-down';
  const chart = latest.e1rm > 0 ? sparkline(weightedRows) : '';
  return `
    <div class="ex-history__summary">
      <div class="ex-history__latest">
        <span class="ex-history__k">Best session estimated 1RM</span>
        <b class="ex-history__v">${latest.e1rm > 0 ? escapeHtml(fmtKg(latest.e1rm)) : '—'}${latest.e1rm > 0 ? '<i> kg</i>' : ''}</b>
        <span class="ex-history__delta ${tone}">${escapeHtml(trendText(rows, trend))}</span>
      </div>
      <p class="ex-history__latest-meta">${escapeHtml(historyDate(latest.date))} · ${escapeHtml(latest.sessionName)} · ${latest.sets} ${latest.sets === 1 ? 'set' : 'sets'}</p>
      ${chart}
      <div class="ex-history__latest-set">
        <span>Top set <b>${escapeHtml(topSetText(latest.topSet))}</b></span>
        <span>Volume <b>${escapeHtml(volumeText(latest.volume))}</b></span>
      </div>
    </div>`;
}

function sessionRows(rows: ExerciseHistoryRow[]): string {
  return `<ul class="ex-history__list">
    ${rows
      .map(
        (row) => `<li class="ex-history__row">
          <div class="ex-history__when">
            <b>${escapeHtml(historyDate(row.date))}</b>
            <span>${escapeHtml(row.sessionName)} · ${row.sets} ${row.sets === 1 ? 'set' : 'sets'}</span>
          </div>
          <div class="ex-history__values">
            <div><span>Top set</span><b>${escapeHtml(topSetText(row.topSet))}</b></div>
            <div><span>Best 1RM</span><b>${escapeHtml(estimateText(row.e1rm))}</b></div>
            <div><span>Volume</span><b>${escapeHtml(volumeText(row.volume))}</b></div>
          </div>
        </li>`
      )
      .join('')}
  </ul>`;
}

function headerMarkup(subtitle: string): string {
  return `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Exercise history</h2>
        <p class="sheet__sub" id="ex-history-sub">${escapeHtml(subtitle)}</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>`;
}

/**
 * Open the history for one exercise. Without a key, the most recently trained
 * exercise is selected. The picker still exposes every logged lift.
 */
export function openExerciseHistorySheet(preferredKey?: string): void {
  const sessions = strengthSorted();
  const options = exerciseHistoryOptions(sessions);
  const { panel } = openSheet({
    label: 'Exercise history',
    className: 'sheet--exercise-history',
  });

  if (!options.length) {
    panel.innerHTML = `
      ${headerMarkup('No strength sessions yet')}
      <div class="sheet__body">
        <div class="empty empty--tight">
          <p class="empty__title">No lift history yet</p>
          <p class="empty__body">Log a strength session with sets, reps and load. This view will show its last ${EXERCISE_HISTORY_LIMIT} appearances.</p>
        </div>
      </div>`;
    return;
  }

  let selected: ExerciseHistoryOption =
    options.find((option) => option.key === preferredKey) ?? options[0];

  panel.innerHTML = `
    ${headerMarkup('')}
    <div class="sheet__body ex-history">
      <label class="field ex-history__picker">
        <span class="field__label">Exercise</span>
        <select class="field__input" id="ex-history-select" aria-label="Choose an exercise to see its history">
          ${options
            .map(
              (option) =>
                `<option value="${escapeHtml(option.key)}" ${option.key === selected.key ? 'selected' : ''}>${escapeHtml(option.name)}</option>`
            )
            .join('')}
        </select>
      </label>
      <div id="ex-history-body" aria-live="polite"></div>
    </div>`;

  const select = must<HTMLSelectElement>(panel, '#ex-history-select');
  const body = must<HTMLElement>(panel, '#ex-history-body');
  const subtitle = must<HTMLElement>(panel, '#ex-history-sub');

  function paintBody(): void {
    selected = options.find((option) => option.key === select.value) ?? options[0];
    const rows = exerciseHistory(sessions, selected.key);
    const group = selected.exerciseId ? EXERCISE_BY_ID.get(selected.exerciseId)?.group : undefined;
    subtitle.textContent = `${selected.name}${group ? ` · ${group}` : ''} · last ${rows.length} ${rows.length === 1 ? 'session' : 'sessions'}`;

    if (!rows.length) {
      body.innerHTML = `<div class="empty empty--tight"><p class="empty__title">No sessions for this lift</p><p class="empty__body">Log a workout with this exercise to start its history.</p></div>`;
      return;
    }

    body.innerHTML = `
      ${summaryMarkup(rows)}
      <p class="section-label ex-history__list-label">Last ${rows.length} ${rows.length === 1 ? 'session' : 'sessions'}</p>
      ${sessionRows(rows)}
      <p class="fine fine--dim ex-history__note">
        Top set is the heaviest completed set; ties go to more reps. Estimated 1RM is the best Epley estimate from any set in the session. Volume is reps × kg for this exercise only. Loads are in kilograms.
      </p>`;
  }

  select.addEventListener('change', paintBody);
  paintBody();
  select.focus();
}
