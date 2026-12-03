import { addDays, dayLabel, monthDay, todayKey } from '../lib/date';
import {
  epley1RM,
  personalBests,
  sessionSets,
  sessionVolume,
} from '../data/exercises';
import { lastRestSeconds, readRest, restClock, restRemaining, startRest, stopRest } from '../lib/rest';
import { escapeHtml, kcal as fmtKcal, kg as fmtKg } from '../lib/format';
import {
  addWorkout,
  getState,
  lastStrengthSession,
  removeStrengthSession,
  removeWorkout,
  strengthSorted,
} from '../lib/store';
import { confirmSheet, icon, toast } from '../ui/dom';
import { openActivitySheet } from '../ui/sheets/activity';
import { openStrengthSheet } from '../ui/sheets/strength';

function setLabel(count: number): string {
  return `${count} ${count === 1 ? 'set' : 'sets'}`;
}

function exerciseLabel(count: number): string {
  return `${count} ${count === 1 ? 'exercise' : 'exercises'}`;
}

let showAllSessions = false;
let restTicker = 0;

export function renderTrain(host: HTMLElement): void {
  const state = getState();
  const today = todayKey();
  const weekStart = addDays(today, -6);
  const sessions = strengthSorted();
  const week = sessions.filter((session) => session.date >= weekStart);
  const workouts = state.workouts.filter((workout) => workout.date >= weekStart);
  const volume = week.reduce((sum, session) => sum + sessionVolume(session), 0);
  const sets = week.reduce((sum, session) => sum + sessionSets(session), 0);
  const minutes =
    week.reduce((sum, session) => sum + session.minutes, 0) +
    workouts.reduce((sum, workout) => sum + workout.minutes, 0);
  const cardioKcal = workouts.reduce((sum, workout) => sum + workout.kcal, 0);
  const burned = week.reduce((sum, session) => sum + session.kcal, 0) + cardioKcal;
  const cardioToday = state.workouts
    .filter((workout) => workout.date === today)
    .reduce((sum, workout) => sum + workout.kcal, 0);
  const allBests = personalBests(sessions);
  const bests = allBests.slice(0, 5);
  const last = lastStrengthSession();
  const recent = showAllSessions ? sessions : sessions.slice(0, 5);
  const rest = readRest();
  const restLeft = rest ? restRemaining(rest) : 0;

  host.innerHTML = `
    <header class="head">
      <div class="head__line">
        <h1 class="head__title">Train</h1>
        <button class="btn btn--primary btn--head" type="button" data-start-strength>${icon('plus', 16)} Workout</button>
      </div>
    </header>

    <div class="kpis">
      <div class="kpi"><span class="kpi__k">Workouts</span><b class="kpi__v">${week.length + workouts.length}</b><span class="kpi__u">last 7 days</span></div>
      <div class="kpi"><span class="kpi__k">Volume</span><b class="kpi__v">${fmtKcal(volume)}<i> kg</i></b><span class="kpi__u">${sets} ${sets === 1 ? 'set' : 'sets'}</span></div>
      <div class="kpi"><span class="kpi__k">Time</span><b class="kpi__v">${minutes}<i> min</i></b><span class="kpi__u">${fmtKcal(burned)} kcal burned</span></div>
      <div class="kpi"><span class="kpi__k">Personal bests</span><b class="kpi__v">${allBests.length}</b><span class="kpi__u">heaviest sets tracked</span></div>
    </div>

    ${
      !sessions.length && !workouts.length
        ? `<div class="notice">
             <p class="notice__title">Strength, recorded properly.</p>
             <p class="notice__body">Log sets, reps and load. Fuel keeps the volume, recent sessions and personal bests — no routine spreadsheet needed.</p>
             <div class="row row--wrap">
               <button class="btn btn--primary" type="button" data-start-strength>${icon('plus', 16)} Start a workout</button>
               <button class="btn btn--ghost" type="button" data-add-cardio>${icon('activity', 16)} Log cardio</button>
             </div>
           </div>`
        : ''
    }

    ${
      last
        ? `<section class="card card--repeat" aria-label="Repeat last workout">
             <div class="repeat-line">
               <div>
                 <span class="card__kicker">Next session</span>
                 <h2 class="repeat-line__name">${escapeHtml(last.name)}</h2>
                 <p class="fine">${setLabel(sessionSets(last))} · ${fmtKcal(sessionVolume(last))} kg volume · ${exerciseLabel(last.exercises.length)}</p>
               </div>
               <button class="btn btn--ghost" type="button" data-repeat>${icon('copy', 16)} Repeat</button>
             </div>
           </section>`
        : ''
    }

    <section class="card rest-card ${rest && restLeft === 0 ? 'is-done' : ''}" aria-label="Rest timer">
      <div class="card__head">
        <h2 class="card__title">${icon('timer', 16)} Rest</h2>
        <span class="card__meta" id="rest-state">${rest ? (restLeft > 0 ? 'counting' : 'ready') : 'not started'}</span>
      </div>
      <div class="rest">
        <b class="rest__clock" id="rest-clock">${rest ? restClock(restLeft) : restClock(lastRestSeconds() * 1_000)}</b>
        <div class="chips chips--wrap">
          ${[60, 90, 120, 180]
            .map((seconds) => `<button class="chip" type="button" data-rest="${seconds}">${seconds < 120 ? `${seconds}s` : `${seconds / 60}m`}</button>`)
            .join('')}
          <button class="iconbtn iconbtn--sm" type="button" data-rest-stop aria-label="Stop rest timer">${icon('close', 14)}</button>
        </div>
      </div>
      <p class="fine fine--dim">${rest ? `After ${escapeHtml(rest.label)}. ` : ''}Tap a length between sets, or use the timer button beside a set. It keeps running when you change tabs or reload, with no sound or vibration.</p>
    </section>

    <section class="card" aria-label="Recent strength sessions">
      <div class="card__head">
        <h2 class="card__title">${icon('dumbbell', 16)} Strength</h2>
        <span class="card__meta">${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'} all time</span>
      </div>
      ${
        recent.length
          ? `<ul class="session-list">${recent
              .map(
                (session) => `
                <li class="session">
                  <div class="session__main">
                    <div class="session__top">
                      <span class="session__name">${escapeHtml(session.name)}</span>
                      <span class="session__date">${escapeHtml(dayLabel(session.date))}</span>
                    </div>
                    <p class="session__meta">${session.exercises.map((exercise) => escapeHtml(exercise.name)).join(' · ')}</p>
                    <p class="session__stats">${setLabel(sessionSets(session))} · ${fmtKcal(sessionVolume(session))} kg · ${session.minutes} min · ${fmtKcal(session.kcal)} kcal</p>
                  </div>
                  <button class="iconbtn iconbtn--danger iconbtn--sm" type="button" data-del-session="${escapeHtml(session.id)}" aria-label="Delete ${escapeHtml(session.name)}">${icon('trash', 15)}</button>
                </li>`
              )
              .join('')}</ul>`
          : `<div class="empty empty--tight"><p class="empty__body">No strength sessions yet. Sets you log here count toward your daily training burn.</p></div>`
      }
      ${sessions.length > 5 ? `<button class="btn btn--ghost btn--block" type="button" data-toggle-sessions>${showAllSessions ? 'Show recent sessions' : `Show all ${sessions.length} sessions`}</button>` : ''}
      <button class="btn btn--ghost btn--block" type="button" data-start-strength>${icon('plus', 16)} Log strength</button>
    </section>

    ${
      bests.length
        ? `<section class="card" aria-label="Personal bests">
             <div class="card__head"><h2 class="card__title">${icon('bolt', 16)} Personal bests</h2><span class="card__meta">heaviest set</span></div>
             <ul class="bests">${bests
               .map(
                 (best) => `<li class="best"><span class="best__name">${escapeHtml(best.name)}</span><span class="best__value">${fmtKg(best.weightKg)} <i>kg × ${best.reps}</i><small>est. 1RM ${fmtKg(epley1RM(best.weightKg, best.reps))} kg</small></span><span class="best__date">${escapeHtml(monthDay(best.date))}</span></li>`
               )
               .join('')}</ul>
           </section>`
        : ''
    }

    <section class="card" aria-label="Cardio">
      <div class="card__head">
        <h2 class="card__title">${icon('activity', 16)} Cardio</h2>
        <span class="card__meta">${fmtKcal(cardioToday)} kcal today</span>
      </div>
      ${
        workouts.length
          ? `<ul class="items">${workouts
              .slice()
              .reverse()
              .map(
                (workout) => `
                <li class="item">
                  <div class="item__main item__main--static"><span class="item__name">${escapeHtml(workout.name)}</span><span class="item__sub">${escapeHtml(dayLabel(workout.date))} · ${workout.minutes} min</span></div>
                  <span class="item__kcal">${fmtKcal(workout.kcal)}</span>
                  <button class="item__del" type="button" data-del-cardio="${escapeHtml(workout.id)}" aria-label="Remove ${escapeHtml(workout.name)}">${icon('close', 15)}</button>
                </li>`
              )
              .join('')}</ul>`
          : `<p class="fine">Walking, running, cycling — any sustained movement can be logged with an estimated burn.</p>`
      }
      <button class="btn btn--ghost btn--block" type="button" data-add-cardio>${icon('plus', 16)} Add cardio</button>
    </section>

    <p class="fine fine--dim page-note">Strength loads are stored in kilograms. Training burn uses the standard MET equation and the minutes saved with each session.</p>`;

  host.querySelectorAll<HTMLButtonElement>('[data-start-strength]').forEach((button) => {
    button.addEventListener('click', () => openStrengthSheet({ date: today }));
  });

  const restClockNode = host.querySelector<HTMLElement>('#rest-clock');
  const restStateNode = host.querySelector<HTMLElement>('#rest-state');
  const restCard = host.querySelector<HTMLElement>('.rest-card');
  const paintRest = (): void => {
    if (!restClockNode || !host.contains(restClockNode)) {
      clearInterval(restTicker);
      return;
    }
    const current = readRest();
    if (!current) {
      restClockNode.textContent = restClock(lastRestSeconds() * 1_000);
      if (restStateNode) restStateNode.textContent = 'not started';
      restCard?.classList.remove('is-done');
      return;
    }
    const left = restRemaining(current);
    restClockNode.textContent = restClock(left);
    if (restStateNode) restStateNode.textContent = left > 0 ? 'counting' : 'ready';
    restCard?.classList.toggle('is-done', left === 0);
  };
  host.querySelectorAll<HTMLButtonElement>('[data-rest]').forEach((button) => {
    button.addEventListener('click', () => {
      startRest(Number(button.dataset.rest));
      paintRest();
    });
  });
  host.querySelector('[data-rest-stop]')?.addEventListener('click', () => {
    stopRest();
    paintRest();
  });
  clearInterval(restTicker);
  restTicker = 0;
  if (restClockNode) {
    restTicker = window.setInterval(paintRest, 1_000);
  }
  host.querySelector('[data-toggle-sessions]')?.addEventListener('click', () => {
    showAllSessions = !showAllSessions;
    renderTrain(host);
  });
  host.querySelector('[data-repeat]')?.addEventListener('click', () => {
    if (last) openStrengthSheet({ from: last });
  });
  host.querySelectorAll<HTMLButtonElement>('[data-add-cardio]').forEach((button) => {
    button.addEventListener('click', () => openActivitySheet({ date: today }));
  });
  host.querySelectorAll<HTMLButtonElement>('[data-del-cardio]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.delCardio ?? '';
      const workout = getState().workouts.find((item) => item.id === id);
      if (!workout) return;
      removeWorkout(id);
      toast(`${workout.name} removed`, {
        label: 'Undo',
        run: () => {
          addWorkout({
            date: workout.date,
            name: workout.name,
            minutes: workout.minutes,
            kcal: workout.kcal,
          });
          toast('Restored');
        },
      });
    });
  });
  host.querySelectorAll<HTMLButtonElement>('[data-del-session]').forEach((button) => {
    button.addEventListener('click', async () => {
      const session = sessions.find((item) => item.id === button.dataset.delSession);
      if (!session) return;
      const ok = await confirmSheet({
        title: 'Delete this workout?',
        body: `${escapeHtml(session.name)} on ${escapeHtml(dayLabel(session.date))} will be removed, including its training burn.`,
        confirm: 'Delete workout',
        danger: true,
      });
      if (!ok) return;
      removeStrengthSession(session.id);
      toast('Workout removed');
    });
  });
}