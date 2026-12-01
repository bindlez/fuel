import { energyChart, weightChart } from '../ui/charts';
import { daysBetween, monthDay, todayKey } from '../lib/date';
import { weightTrend } from '../lib/trend';
import { escapeHtml, kcal as fmtKcal, grams as fmtG, kg as fmtKg, kgToLb, pct } from '../lib/format';
import {
  getState,
  series,
  streak,
  targets,
  weightsSorted,
} from '../lib/store';
import { icon } from '../ui/dom';
import { openWeightSheet } from '../ui/sheets/weight';

export function renderProgress(host: HTMLElement, days: 7 | 30, setDays: (days: 7 | 30) => void): void {
  const target = targets();
  const data = series(todayKey(), days);
  const logged = data.filter((day) => day.logged);

  // One pass over the range; averages use logged days only.
  let kcalSum = 0;
  let pSum = 0;
  let cSum = 0;
  let fSum = 0;
  let onTarget = 0;
  for (const day of logged) {
    kcalSum += day.totals.kcal;
    pSum += day.totals.p;
    cSum += day.totals.c;
    fSum += day.totals.f;
    if (Math.abs(day.totals.kcal - target.kcal) <= target.kcal * 0.1) onTarget++;
  }
  const denominator = Math.max(1, logged.length);
  const avgKcal = logged.length ? kcalSum / logged.length : 0;
  const avgProtein = pSum / denominator;
  const avgCarbs = cSum / denominator;
  const avgFat = fSum / denominator;

  const imperial = getState().settings.profile.units === 'imperial';
  const trend = weightTrend(weightsSorted(), days, todayKey());
  const weightLogs = trend.points;
  const first = trend.first;
  const last = trend.last;
  const span = Math.max(1, trend.spanDays);
  const change = trend.change;
  const perWeek = trend.perWeek;
  const weightPoints = weightLogs.map((log) => ({
    x: first ? daysBetween(first.date, log.date) / span : 0.5,
    y: imperial ? kgToLb(log.kg) : log.kg,
  }));

  const heat = series(todayKey(), 70);
  const activeDays = heat.filter((day) => day.logged).length;
  const streakDays = streak();

  const weightCard =
    first && last
      ? `<div class="chart chart--weight"><canvas id="weight-chart" role="img" aria-label="${
           first.date === last.date
             ? `Weight on ${monthDay(first.date)}`
             : `Weight trend from ${monthDay(first.date)} to ${monthDay(last.date)}`
         }."></canvas></div>
         <div class="chart__axis"><span>${monthDay(first.date)}</span>${
           first.date === last.date ? '' : `<span>${monthDay(last.date)}</span>`
         }</div>
         <div class="weight-line">
           <span class="weight-line__now">${imperial ? kgToLb(last.kg).toFixed(1) : fmtKg(last.kg)} <i>${imperial ? 'lb' : 'kg'}</i></span>
           <span class="weight-line__change">${
             change === null
               ? 'Log another weigh-in to see a trend'
               : `${change > 0 ? '+' : '−'}${Math.abs(imperial ? kgToLb(change) : change).toFixed(1)} ${imperial ? 'lb' : 'kg'} across ${trend.spanDays} ${trend.spanDays === 1 ? 'day' : 'days'}`
           }</span>
         </div>`
      : `<div class="empty empty--tight">
           <p class="empty__title">No weight logged yet</p>
           <p class="empty__body">Weekly averages beat daily noise. One weigh-in a day is enough.</p>
           <button class="btn btn--primary" type="button" data-log-weight>Log weight</button>
         </div>`;

  host.innerHTML = `
    <header class="head">
      <div class="head__line">
        <h1 class="head__title">Progress</h1>
        <div class="seg" role="group" aria-label="Range">
          <button class="seg__btn ${days === 7 ? 'is-on' : ''}" type="button" data-range="7">7 days</button>
          <button class="seg__btn ${days === 30 ? 'is-on' : ''}" type="button" data-range="30">30 days</button>
        </div>
      </div>
    </header>

    <div class="kpis">
      <div class="kpi"><span class="kpi__k">Avg intake</span><b class="kpi__v">${fmtKcal(avgKcal)}</b><span class="kpi__u">kcal / day</span></div>
      <div class="kpi"><span class="kpi__k">Days logged</span><b class="kpi__v">${logged.length}<i>/${days}</i></b><span class="kpi__u">${onTarget} within 10% of target</span></div>
      <div class="kpi"><span class="kpi__k">Avg protein</span><b class="kpi__v">${fmtG(avgProtein)}</b><span class="kpi__u">of ${target.protein} g target</span></div>
      <div class="kpi"><span class="kpi__k">Streak</span><b class="kpi__v">${streakDays}</b><span class="kpi__u">${streakDays === 1 ? 'day' : 'days'} in a row</span></div>
    </div>

    <section class="card" aria-label="Energy">
      <div class="card__head">
        <h2 class="card__title">${icon('chart', 16)} Energy</h2>
        <span class="card__meta">${fmtKcal(target.kcal)} target</span>
      </div>
      <div class="chart chart--energy"><canvas id="energy-chart" role="img" aria-label="Calorie bars for the last ${days} days. Average ${fmtKcal(avgKcal)} kcal against a ${fmtKcal(target.kcal)} kcal target."></canvas></div>
      <div class="chart__axis"><span>${monthDay(data[0].date)}</span><span>Today</span></div>
      <p class="fine fine--dim">Bars are food only. Dashed line is your daily target; days over it by more than 10% are amber.</p>
    </section>

    <section class="card" aria-label="Weight">
      <div class="card__head">
        <h2 class="card__title">${icon('scale', 16)} Weight</h2>
        <span class="card__meta">${
          perWeek === null
            ? 'Log two weights to see a trend'
            : `${perWeek >= 0 ? '+' : '−'}${Math.abs(imperial ? kgToLb(perWeek) : perWeek).toFixed(2)} ${imperial ? 'lb' : 'kg'} / week`
        }</span>
      </div>
      ${weightCard}
    </section>

    <section class="card" aria-label="Macro averages">
      <div class="card__head">
        <h2 class="card__title">Daily averages</h2>
        <span class="card__meta">logged days only</span>
      </div>
      <div class="macros macros--loose">
        <div class="macro macro--p">
          <div class="macro__top"><span>Protein</span><b>${fmtG(avgProtein)}<i>/${target.protein} g</i></b></div>
          <div class="macro__bar"><i style="width:${pct(avgProtein, target.protein)}%"></i></div>
        </div>
        <div class="macro macro--c">
          <div class="macro__top"><span>Carbs</span><b>${fmtG(avgCarbs)}<i>/${target.carbs} g</i></b></div>
          <div class="macro__bar"><i style="width:${pct(avgCarbs, target.carbs)}%"></i></div>
        </div>
        <div class="macro macro--f">
          <div class="macro__top"><span>Fat</span><b>${fmtG(avgFat)}<i>/${target.fat} g</i></b></div>
          <div class="macro__bar"><i style="width:${pct(avgFat, target.fat)}%"></i></div>
        </div>
      </div>
    </section>

    <section class="card" aria-label="Consistency">
      <div class="card__head">
        <h2 class="card__title">Consistency</h2>
        <span class="card__meta">${activeDays} of 70 days</span>
      </div>
      <div class="heat" role="img" aria-label="${activeDays} logged days in the last 70">
        ${heat
          .map(
            (day) =>
              `<i class="heat__d ${day.logged ? 'is-on' : ''}" title="${escapeHtml(monthDay(day.date))}${day.logged ? ` · ${fmtKcal(day.totals.kcal)} kcal` : ' · not logged'}"></i>`
          )
          .join('')}
      </div>
      <div class="heat__foot"><span>10 weeks ago</span><span>Today</span></div>
    </section>

    <p class="fine fine--dim page-note">Averages use logged days only, so a missed day does not flatter the numbers.</p>`;

  host.querySelectorAll<HTMLButtonElement>('[data-range]').forEach((button) => {
    button.addEventListener('click', () => setDays(Number(button.dataset.range) === 7 ? 7 : 30));
  });

  host.querySelector('[data-log-weight]')?.addEventListener('click', () =>
    openWeightSheet({ date: todayKey() })
  );

  const energyCanvas = host.querySelector<HTMLCanvasElement>('#energy-chart');
  if (energyCanvas) {
    energyChart(
      energyCanvas,
      data.map((day) => ({ value: day.totals.kcal, logged: day.logged })),
      target.kcal
    );
  }

  const weightCanvas = host.querySelector<HTMLCanvasElement>('#weight-chart');
  if (weightCanvas) weightChart(weightCanvas, weightPoints);
}
