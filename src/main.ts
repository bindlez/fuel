import './styles.css';
import { flush, load, readMirror, requestPersistence } from './lib/db';
import { todayKey } from './lib/date';
import { getState, hydrate, subscribe, type Meal } from './lib/store';
import { applyTheme } from './lib/theme';
import { releaseCharts } from './ui/charts';
import { icon } from './ui/dom';
import { openFoodSheet } from './ui/sheets/food';
import { openOnboarding } from './ui/sheets/onboarding';
import { renderProgress } from './views/progress';
import { renderPlan } from './views/plan';
import { renderSettings } from './views/settings';
import { renderToday } from './views/today';
import { renderTrain } from './views/train';

type Tab = 'today' | 'plan' | 'train' | 'progress' | 'settings';

const appRoot = document.getElementById('app');
if (!appRoot) throw new Error('App root missing');
const app: HTMLElement = appRoot;

let tab: Tab = 'today';
let viewDate = todayKey();
let planDate = todayKey();
let range: 7 | 30 = 7;

function readTab(): Tab {
  const raw = location.hash.replace(/^#\/?/, '');
  if (raw === 'plan' || raw === 'train' || raw === 'progress' || raw === 'settings') return raw;
  return 'today';
}

function mealForNow(): Meal {
  const hour = new Date().getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 21) return 'dinner';
  return 'snack';
}

function shellMarkup(): string {
  return `
    <div class="shell">
      <aside class="rail" aria-label="Primary">
        <a class="rail__brand" href="#today">FUEL<span>.</span></a>
        <nav class="rail__nav">
          <a class="rail__link" href="#today" data-tab="today">${icon('chart', 18)} Today</a>
          <a class="rail__link" href="#plan" data-tab="plan">${icon('calendar', 18)} Plan</a>
          <a class="rail__link" href="#train" data-tab="train">${icon('dumbbell', 18)} Train</a>
          <a class="rail__link" href="#progress" data-tab="progress">${icon('activity', 18)} Progress</a>
          <a class="rail__link" href="#settings" data-tab="settings">${icon('sliders', 18)} Settings</a>
        </nav>
        <button class="btn btn--primary rail__cta" type="button" id="rail-log">${icon('plus', 18)} Log food</button>
        <p class="rail__foot"><i class="dot"></i> Offline · on device</p>
      </aside>

      <main class="content">
        <div class="topbar">
          <a class="topbar__brand" href="#today">FUEL<span>.</span></a>
          <span class="pill"><i class="dot"></i> offline</span>
        </div>
        <div id="view" class="view"></div>
      </main>

      <nav class="tabbar" aria-label="Primary">
        <a class="tabbar__btn" href="#today" data-tab="today">${icon('chart', 21)}<span>Today</span></a>
        <a class="tabbar__btn" href="#plan" data-tab="plan">${icon('calendar', 21)}<span>Plan</span></a>
        <a class="tabbar__btn" href="#train" data-tab="train">${icon('dumbbell', 21)}<span>Train</span></a>
        <a class="tabbar__btn" href="#progress" data-tab="progress">${icon('activity', 21)}<span>Progress</span></a>
        <a class="tabbar__btn" href="#settings" data-tab="settings">${icon('sliders', 21)}<span>Settings</span></a>
      </nav>
    </div>`;
}

function paintNav(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-tab]').forEach((link) => {
    const active = link.dataset.tab === tab;
    link.classList.toggle('is-on', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function renderApp(): void {
  const view = app.querySelector<HTMLElement>('#view');
  if (!view) return;
  releaseCharts();
  try {
    if (tab === 'today') {
      renderToday(view, viewDate, (next) => {
        viewDate = next;
        renderApp();
      });
    } else if (tab === 'plan') {
      renderPlan(view, planDate, (next) => {
        planDate = next;
        renderApp();
      });
    } else if (tab === 'train') {
      renderTrain(view);
    } else if (tab === 'progress') {
      renderProgress(view, range, (next) => {
        range = next;
        renderApp();
      });
    } else {
      renderSettings(view);
    }
  } catch (error) {
    console.error('Render failed', error);
    view.innerHTML = `<div class="empty">
      <p class="empty__title">Something went wrong rendering this screen</p>
      <p class="empty__body">Reload to continue. Your data is saved on this device.</p>
    </div>`;
  }
  paintNav();
}

function openLog(): void {
  if (document.querySelector('dialog[open]')) return;
  const date = tab === 'today' ? viewDate : todayKey();
  openFoodSheet({ date, meal: mealForNow() });
}

/** Record the moment the first screen exists. Shown in Settings → Engine. */
function markReady(): void {
  try {
    performance.mark('fuel-ready');
    performance.measure('fuel-ready', 'navigationStart', 'fuel-ready');
  } catch {
    /* no Performance API: the diagnostics row falls back to load timing */
  }
}

function startUi(): void {
  app.innerHTML = shellMarkup();
  document.documentElement.classList.remove('is-locked');
  renderApp();

  document.getElementById('rail-log')?.addEventListener('click', openLog);

  subscribe(renderApp);

  window.addEventListener('hashchange', () => {
    tab = readTab();
    window.scrollTo(0, 0);
    renderApp();
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openLog();
    }
  });

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  if (!getState().onboarded) openOnboarding();

  // Best effort: ask the browser not to evict the diary under storage pressure.
  void requestPersistence();

  document.getElementById('boot')?.remove();
  markReady();

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* offline caching is a bonus; the app works without it */
      });
    };
    // Boot can finish after the load event; register immediately in that case.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}

async function boot(): Promise<void> {
  applyTheme();
  const mirror = readMirror();
  if (mirror) {
    // Render from the synchronous mirror first; IndexedDB reconciles just after.
    hydrate(mirror);
  } else {
    let loaded: unknown = null;
    try {
      loaded = await load();
    } catch (error) {
      console.error('Could not read saved data', error);
    }
    hydrate(loaded);
  }

  tab = readTab();
  if (!location.hash) history.replaceState(null, '', '#today');
  startUi();

  if (mirror) {
    try {
      const loaded = await load();
      // The mirror is written synchronously, so it is usually the freshest.
      // If a killed page left IndexedDB newer, replace the view once.
      if ((loaded?.savedAt ?? 0) > (getState().savedAt ?? 0)) hydrate(loaded);
    } catch {
      /* the mirror is already on screen */
    }
  }
}

void boot();
