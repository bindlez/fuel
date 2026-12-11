import { toKey, todayKey } from '../lib/date';
import {
  clearEntries,
  coachSafety,
  getState,
  importState,
  loadSampleDay,
  mergeState,
  previewMerge,
  setManual,
  setManualTargets,
  targets,
  updateHabits,
} from '../lib/store';
import { backupAge } from '../lib/backup';
import { exportCsv, exportJson } from '../lib/export';
import {
  autoBackupStatus,
  backupFileName,
  backupNow,
  chooseAutoBackupFolder,
  initAutoBackup,
  reconnectAutoBackup,
  stopAutoBackup,
  subscribeAutoBackup,
  type AutoBackupStatus,
} from '../lib/auto-backup';
import {
  persistenceStatus,
  requestPersistence,
  storageLabel,
  storageUsage,
} from '../lib/db';
import { perfSummary } from '../lib/perf';
import { escapeHtml, kcal as fmtKcal } from '../lib/format';
import { canInstall, isStandalone, promptInstall } from '../lib/install';
import { confirmSheet, icon, openSheet, toast } from '../ui/dom';
import { readTheme, setTheme, type ThemePreference } from '../lib/theme';
import { mountProfileForm, targetsMarkup } from '../ui/profile-form';
import { openFoodsSheet } from '../ui/sheets/foods';
import { openCsvImportSheet } from '../ui/sheets/import';
import { openCoachSetupSheet } from '../ui/sheets/coach';
import { ALLERGEN_LABEL, DIET_LABEL } from '../lib/coach/types';
import { APP_VERSION } from '../lib/version';
import {
  BackupParseError,
  MAX_BACKUP_BYTES,
  parseBackup,
} from '../lib/backup-import';

let stopAutoStatus: (() => void) | null = null;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

function backupLine(lastExportAt: number, entries: { date: string }[]): string {
  const earliest = entries.length
    ? entries.reduce((min, entry) => (entry.date < min ? entry.date : min), entries[0].date)
    : null;
  const age = backupAge(lastExportAt, earliest, Date.now());
  if (!age) return 'No backup yet — this device is the only copy.';
  if (age.since === 'export') {
    return age.days === 0
      ? 'Last backup today.'
      : age.days === 1
        ? 'Last backup yesterday.'
        : `Last backup ${age.days} days ago.`;
  }
  return `Never backed up. Your diary started ${age.days} ${age.days === 1 ? 'day' : 'days'} ago and lives only on this device.`;
}

function autoBackupWhen(at: number | null): string {
  if (!at) return 'No automatic backup written yet.';
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return toKey(date) === todayKey()
    ? `Last automatic backup today at ${time}.`
    : `Last automatic backup on ${date.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${time}.`;
}

function autoBackupMarkup(auto: AutoBackupStatus): string {
  const file = backupFileName();
  const head = (label: string, stateClass: string): string => `
    <div class="auto-backup__head">
      <b>Automatic backup</b>
      <span class="auto-backup__state ${stateClass}">${label}</span>
    </div>`;

  if (!auto.supported) {
    return `
      <div class="auto-backup" id="auto-backup">
        ${head('Off', 'is-off')}
        <p class="fine fine--warn">This browser cannot write to a folder. Use Export JSON after changes.</p>
      </div>`;
  }

  if (!auto.initialized) {
    return `
      <div class="auto-backup" id="auto-backup">
        ${head('Checking…', 'is-off')}
        <p class="fine fine--dim">Checking for a saved backup folder…</p>
      </div>`;
  }

  if (!auto.folderName) {
    return `
      <div class="auto-backup" id="auto-backup">
        ${head('Off', 'is-off')}
        <p class="fine">Choose a folder once. Fuel writes <code>${escapeHtml(file)}</code> there after each change. It replaces that day's file; older days stay. Fuel does not upload it.</p>
        <button class="btn btn--ghost btn--block" type="button" id="auto-backup-choose">
          ${icon('download', 16)} Choose backup folder
        </button>
        <p class="fine fine--dim">If folder access is unavailable, Export JSON is the manual fallback.</p>
      </div>`;
  }

  const paused = auto.permission !== 'granted';
  const remembered = auto.remembered
    ? ''
    : `<p class="fine fine--warn">This browser could not remember the folder. You may need to choose it again after a reload.</p>`;
  const access = paused
    ? `<p class="fine fine--warn">Folder access needs a reconnect before Fuel can write again.</p>`
    : '';
  const error = auto.error ? `<p class="fine fine--warn">${escapeHtml(auto.error)}</p>` : '';
  const actions = paused
    ? `<div class="auto-backup__actions">
         <button class="btn btn--ghost" type="button" id="auto-backup-reconnect">Reconnect folder</button>
         <button class="btn btn--ghost" type="button" id="auto-backup-change">Change folder</button>
       </div>`
    : `<div class="auto-backup__actions">
         <button class="btn btn--ghost" type="button" id="auto-backup-now" ${auto.saving ? 'disabled' : ''}>${auto.saving ? 'Backing up…' : 'Back up now'}</button>
         <button class="btn btn--ghost" type="button" id="auto-backup-change">Change folder</button>
       </div>`;

  return `
    <div class="auto-backup" id="auto-backup">
      ${head(paused ? 'Access needed' : 'On', paused ? 'is-paused' : 'is-on')}
      <p class="auto-backup__folder">
        <b>${escapeHtml(auto.folderName)}</b>
        <span>${escapeHtml(file)}</span>
      </p>
      <p class="fine fine--dim">${autoBackupWhen(auto.lastAt)}${auto.saving ? ' Writing now…' : ''}</p>
      <p class="fine fine--dim">After a change Fuel replaces today's file. Files from earlier days stay.</p>
      ${remembered}
      ${access}
      ${error}
      ${actions}
      <button class="btn btn--ghost btn--danger-text btn--block" type="button" id="auto-backup-stop">Stop automatic backup</button>
      <p class="fine fine--dim">If this folder cannot be written, use Export JSON as the manual fallback.</p>
    </div>`;
}

function repaintBackupLine(host: HTMLElement): void {
  const line = host.querySelector<HTMLElement>('#backup-age');
  if (!line) return;
  const state = getState();
  line.textContent = backupLine(state.lastExportAt, state.entries);
  line.classList.toggle('fine--warn', !state.lastExportAt);
}

function repaintAutoBackupCard(host: HTMLElement): void {
  const current = host.querySelector('#auto-backup');
  if (!current) return;
  const template = document.createElement('div');
  template.innerHTML = autoBackupMarkup(autoBackupStatus());
  const next = template.firstElementChild;
  if (!next) return;
  current.replaceWith(next);
  bindAutoBackupActions(host);
}

function bindAutoBackupActions(host: HTMLElement): void {
  host.querySelector('#auto-backup-choose')?.addEventListener('click', () => {
    void chooseBackupFolder(host);
  });
  host.querySelector('#auto-backup-change')?.addEventListener('click', () => {
    void chooseBackupFolder(host);
  });
  host.querySelector('#auto-backup-reconnect')?.addEventListener('click', () => {
    void reconnectBackup(host);
  });
  host.querySelector('#auto-backup-now')?.addEventListener('click', () => {
    void backupNowFromSettings(host);
  });
  host.querySelector('#auto-backup-stop')?.addEventListener('click', () => {
    void stopBackup(host);
  });
}

async function chooseBackupFolder(host: HTMLElement): Promise<void> {
  const result = await chooseAutoBackupFolder();
  if (result.reason === 'cancelled') return;
  repaintAutoBackupCard(host);
  repaintBackupLine(host);
  const status = autoBackupStatus();
  if (result.ok) {
    toast(status.remembered ? 'Automatic backup on' : 'Automatic backup on for this visit');
  } else if (result.reason === 'unsupported') {
    toast('This browser cannot write to a folder');
  } else if (result.reason === 'denied') {
    toast('Folder access was not granted');
  } else {
    toast(status.error ?? 'Could not write the backup');
  }
}

async function reconnectBackup(host: HTMLElement): Promise<void> {
  const ok = await reconnectAutoBackup();
  repaintAutoBackupCard(host);
  repaintBackupLine(host);
  toast(ok ? 'Automatic backup connected' : autoBackupStatus().error ?? 'Folder access was not granted');
}

async function backupNowFromSettings(host: HTMLElement): Promise<void> {
  const button = host.querySelector<HTMLButtonElement>('#auto-backup-now');
  if (button) {
    button.disabled = true;
    button.textContent = 'Backing up…';
  }
  const ok = await backupNow();
  repaintAutoBackupCard(host);
  repaintBackupLine(host);
  toast(ok ? 'Backup written to the folder' : autoBackupStatus().error ?? 'Could not write the backup');
}

async function stopBackup(host: HTMLElement): Promise<void> {
  await stopAutoBackup();
  repaintAutoBackupCard(host);
  repaintBackupLine(host);
  toast('Automatic backup off');
}

function importData(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.hidden = true;
  document.body.append(input);
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) {
      input.remove();
      return;
    }
    if (file.size > MAX_BACKUP_BYTES) {
      input.remove();
      toast('That backup is larger than 25 MB');
      return;
    }
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => {
      input.remove();
      toast('Could not read that backup');
    };
    reader.onload = () => {
      input.remove();
      try {
        if (typeof reader.result !== 'string') throw new BackupParseError('invalid');
        const payload = parseBackup(reader.result, file.size);
        const entries = payload.entries as unknown[];
        const counts = previewMerge(payload);
        const { panel, close } = openSheet({ label: 'Import a backup', className: 'sheet--confirm' });
        panel.innerHTML = `
          <header class="sheet__head">
            <h2 class="sheet__title">Import this backup?</h2>
            <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
          </header>
          <div class="sheet__body">
            <p class="sheet__copy">Merge keeps everything already on this device and adds what is missing. Food entries with the same id keep the newest copy.</p>
            <ul class="import-counts">
              <li><b>${counts.added}</b><span>new food ${counts.added === 1 ? 'entry' : 'entries'}</span></li>
              <li><b>${counts.updated}</b><span>newer copies of existing entries</span></li>
              <li><b>${counts.skipped}</b><span>already up to date</span></li>
              <li><b>${counts.other}</b><span>other records (weigh-ins, water, training, notes, foods, plates)</span></li>
            </ul>
            <p class="fine fine--dim">Your profile, targets and appearance stay as they are on this device.</p>
            <div class="row row--end">
              <button class="btn btn--ghost" type="button" data-cancel>Cancel</button>
              <button class="btn btn--ghost btn--danger-text" type="button" data-replace>Replace everything</button>
              <button class="btn btn--primary" type="button" data-merge>Merge backup</button>
            </div>
          </div>`;
        panel.querySelector('[data-cancel]')?.addEventListener('click', close);
        panel.querySelector('[data-merge]')?.addEventListener('click', () => {
          const result = mergeState(payload);
          close();
          toast(
            `${result.added} added · ${result.updated} updated · ${result.skipped} already here`
          );
        });
        panel.querySelector('[data-replace]')?.addEventListener('click', async () => {
          close();
          const count = entries.length;
          const ok = await confirmSheet({
            title: 'Replace your data?',
            body: `This file contains ${count} food ${count === 1 ? 'entry' : 'entries'}. Replacing deletes everything currently stored on this device.`,
            confirm: 'Import and replace',
            danger: true,
          });
          if (!ok) return;
          importState(payload);
          toast('Data imported');
        });
      } catch (error) {
        toast(
          error instanceof BackupParseError && error.code === 'too-large'
            ? 'That backup is larger than 25 MB'
            : 'That file is not a Fuel export'
        );
      }
    };
    reader.readAsText(file);
  });
  input.click();
}

export function renderSettings(host: HTMLElement): void {
  stopAutoStatus?.();
  stopAutoStatus = null;
  const state = getState();
  const auto = autoBackupStatus();
  const manual = state.settings.manual;
  const current = targets();
  const perf = perfSummary();
  const firstRender = perf.readyMs ?? perf.loadMs;
  const entryCount = state.entries.length;
  const recipeCount = state.recipes.length;
  const customCount = state.customFoods.length;
  const habits = state.settings.habits;
  const coach = state.settings.coach;
  const coachGate = coachSafety();
  const coachRules = [
    ...(coach.restrictions.diet === 'none' ? [] : [DIET_LABEL[coach.restrictions.diet]]),
    ...coach.restrictions.allergens.map((allergen) => ALLERGEN_LABEL[allergen]),
  ];
  const coachStatusLabel =
    coach.status === 'unset'
      ? 'Not set up'
      : coach.status === 'blocked' || !coachGate.allowed
        ? 'Safety hold'
        : coach.status === 'active'
          ? 'On'
          : coach.status === 'paused'
            ? 'Paused'
            : coach.status;
  const installed = isStandalone();
  const installable = canInstall();
  const backup = backupLine(state.lastExportAt, state.entries);
  const theme = readTheme();
  const splitTotal = habits.mealSplit.reduce((sum, value) => sum + value, 0);

  host.innerHTML = `
    <header class="head">
      <div class="head__line">
        <h1 class="head__title">Settings</h1>
        <span class="chip chip--static">v${APP_VERSION}</span>
      </div>
    </header>

    <section class="card" aria-label="Targets">
      <div class="card__head">
        <h2 class="card__title">Your daily target</h2>
        <label class="switch">
          <input type="checkbox" id="manual-toggle" ${manual ? 'checked' : ''} />
          <span>Manual</span>
        </label>
      </div>
      <div id="targets-summary">${targetsMarkup()}</div>
      ${
        manual
          ? `<div class="pf__grid pf__grid--tight" id="manual-fields">
               <label class="field"><span class="field__label">Calories</span><input class="field__input" type="number" inputmode="numeric" min="800" max="6000" step="10" value="${current.kcal}" data-target="kcal" /></label>
               <label class="field"><span class="field__label">Protein g</span><input class="field__input" type="number" inputmode="numeric" min="0" max="400" step="1" value="${current.protein}" data-target="protein" /></label>
               <label class="field"><span class="field__label">Carbs total g</span><input class="field__input" type="number" inputmode="numeric" min="0" max="900" step="1" value="${current.carbs}" data-target="carbs" /></label>
               <label class="field"><span class="field__label">Fat g</span><input class="field__input" type="number" inputmode="numeric" min="0" max="300" step="1" value="${current.fat}" data-target="fat" /></label>
             </div>
             <p class="fine fine--dim">Manual mode ignores your profile. Carbs are entered as total grams; net mode subtracts fibre only for display. Turn it off to go back to automatic targets.</p>`
          : ''
      }
      <p class="fine fine--dim">Targets are a starting point. Adjust from real weekly results, not daily noise.</p>
    </section>

    <section class="card" aria-label="Your details">
      <div class="card__head"><h2 class="card__title">Your details</h2></div>
      <div id="profile-form"></div>
    </section>

    <section class="card" aria-label="Daily habits">
      <div class="card__head"><h2 class="card__title">Daily habits</h2><span class="card__meta">on-device only</span></div>
      <div class="pf__grid pf__grid--tight">
        <label class="field"><span class="field__label">Water target (ml)</span><input class="field__input" type="number" inputmode="numeric" min="500" max="6000" step="100" value="${habits.waterMl}" data-habit="waterMl" /></label>
        <label class="field"><span class="field__label">Fasting goal (hours)</span><input class="field__input" type="number" inputmode="numeric" min="10" max="48" step="1" value="${habits.fastHours}" data-habit="fastHours" /></label>
      </div>
      <div class="prefs">
        <label class="pref">
          <span><b>Net carbs</b><small>Subtract fibre from carb totals and the carb target.</small></span>
          <input type="checkbox" data-pref="netCarbs" ${habits.netCarbs ? 'checked' : ''} />
        </label>
        <label class="pref">
          <span><b>Add exercise to budget</b><small>Credit cardio and strength burn to today's calorie allowance.</small></span>
          <input type="checkbox" data-pref="exerciseCredit" ${habits.exerciseCredit ? 'checked' : ''} />
        </label>
      </div>
      <p class="fine fine--dim">Sets the water bar, fasting quick-start and how Today counts carbs and training. Fasting is a timer, not a medical prescription.</p>
    </section>

    <section class="card" aria-label="Food coach">
      <div class="card__head">
        <h2 class="card__title">Food coach</h2>
        <span class="card__meta">${coachStatusLabel}</span>
      </div>
      <p class="fine">Diet and allergen rules for “What fits?”. Suggestions use up to three realistic servings and never change your target.</p>
      <div class="chips chips--wrap">
        ${coachRules.length ? coachRules.map((rule) => `<span class="chip chip--static">${escapeHtml(rule)}</span>`).join('') : '<span class="chip chip--static">No rules selected</span>'}
      </div>
      ${coachGate.blocks.length ? `<p class="fine fine--warn">${escapeHtml(coachGate.blocks[0].message)}</p>` : ''}
      ${!coachGate.blocks.length && coachGate.cautions.length ? `<p class="fine fine--warn">${escapeHtml(coachGate.cautions[0].message)}</p>` : ''}
      <button class="btn btn--ghost btn--block" type="button" data-coach-setup>${coach.status === 'unset' ? 'Set up food coach' : 'Edit food rules'}</button>
    </section>

    <section class="card" aria-label="Meals and budget">
      <div class="card__head"><h2 class="card__title">Meals &amp; budget</h2><span class="card__meta">${splitTotal}%</span></div>
      <div class="seg seg--wide seg--two" role="group" aria-label="Budget type">
        <button class="seg__btn ${habits.budgetMode === 'daily' ? 'is-on' : ''}" type="button" data-budget="daily">Daily target</button>
        <button class="seg__btn ${habits.budgetMode === 'weekly' ? 'is-on' : ''}" type="button" data-budget="weekly">Weekly budget</button>
      </div>
      <p class="fine fine--dim">${habits.budgetMode === 'weekly' ? `Today shows a rolling seven-day balance as well as the daily ring. The window is capped at seven days, so a deficit never rolls forward forever.${habits.exerciseCredit ? ' Training credit is included in the weekly target.' : ''}` : 'A daily target keeps the ring as the single measure. Switch to weekly to see a rolling seven-day balance.'}</p>
      <p class="section-label">Calorie share by meal</p>
      <div class="pf__grid pf__grid--tight split-grid">
        ${['Breakfast', 'Lunch', 'Dinner', 'Snacks']
          .map(
            (label, index) => `<label class="field"><span class="field__label">${label} %</span><input class="field__input" type="number" inputmode="numeric" min="0" max="100" step="1" value="${habits.mealSplit[index]}" data-meal-share="${index}" /></label>`
          )
          .join('')}
      </div>
      <p class="fine ${splitTotal === 100 ? '' : 'fine--warn'}" id="split-total">Meal shares total ${splitTotal}%${splitTotal === 100 ? '' : ' — adjust to 100%'}.</p>
      <p class="fine fine--dim">Each meal header compares its calories with its share of the budget. Meals are a guide, not a hard limit; the daily ring remains the total.</p>
    </section>

    <section class="card" aria-label="Appearance">
      <div class="card__head"><h2 class="card__title">Appearance</h2><span class="card__meta">on this device</span></div>
      <div class="seg seg--wide" role="group" aria-label="Theme">
        ${(['system', 'dark', 'light'] as ThemePreference[])
          .map(
            (option) => `<button class="seg__btn ${theme === option ? 'is-on' : ''}" type="button" data-theme-pref="${option}">${option[0].toUpperCase()}${option.slice(1)}</button>`
          )
          .join('')}
      </div>
      <p class="fine fine--dim">System follows your device's light or dark preference. This is a display choice and is not stored in the diary.</p>
    </section>

    <section class="card" aria-label="My foods">
      <div class="card__head"><h2 class="card__title">My foods</h2><span class="card__meta">${customCount} saved</span></div>
      <p class="fine">Custom foods use your own serving size and stay searchable offline. Edit or remove them without touching logged history.</p>
      <button class="btn btn--ghost btn--block" type="button" id="manage-foods">${icon('list', 16)} Manage custom foods</button>
    </section>

    <section class="card" aria-label="Data">
      <div class="card__head"><h2 class="card__title">Data</h2><span class="card__meta">on this device only</span></div>
      ${autoBackupMarkup(auto)}
      <div class="settings-actions">
        <button class="btn btn--ghost" type="button" id="export">${icon('download', 16)} Export JSON</button>
        <button class="btn btn--ghost" type="button" id="export-csv">${icon('download', 16)} Export CSV</button>
        <button class="btn btn--ghost" type="button" id="import">${icon('upload', 16)} Import backup</button>
        <button class="btn btn--ghost" type="button" id="import-csv-tracker">${icon('upload', 16)} Import tracker CSV</button>
        <button class="btn btn--ghost" type="button" id="sample">Load sample day</button>
        <button class="btn btn--ghost btn--danger-text" type="button" id="erase">${icon('trash', 16)} Erase entries</button>
      </div>
      <p class="fine ${state.lastExportAt ? '' : 'fine--warn'}" id="backup-age">${escapeHtml(backup)}</p>
      <p class="fine fine--dim">
        No account exists. Automatic backup writes to the folder you choose. If it is off or
        cannot write, Export JSON is the manual fallback and your portability. Import it on any
        device to pick up where you left off. A MyFitnessPal or Cronometer diary CSV also
        imports as meal entries, read on this device only.
      </p>
    </section>

    <section class="card" aria-label="Install">
      <div class="card__head"><h2 class="card__title">Install</h2></div>
      ${
        installed
          ? `<p class="fine">Running installed. It launches full screen and works with no signal.</p>`
          : `<p class="fine">Add Fuel to your home screen and it behaves like an app: full screen, instant start, offline logs.</p>
             <ul class="steps">
               <li><b>Android</b> — Chrome menu ⋮ → <i>Add to Home screen</i>.</li>
               <li><b>iPhone / iPad</b> — Safari share button → <i>Add to Home Screen</i>.</li>
             </ul>
             ${installable ? `<button class="btn btn--primary btn--block" type="button" id="install">Install Fuel</button>` : ''}`
      }
    </section>

    <section class="card" aria-label="About">
      <div class="card__head"><h2 class="card__title">Engine</h2><span class="card__meta">measured, this session</span></div>
      <dl class="diagnostics">
        <div><dt>First render</dt><dd>${firstRender === null ? '—' : `${Math.round(firstRender)} ms`}</dd></div>
        <div><dt>Search engine (median)</dt><dd>${perf.search === null ? 'not run yet' : `${perf.search.toFixed(2)} ms`}${perf.searchSamples ? `<i> ${perf.searchSamples} ${perf.searchSamples === 1 ? 'sample' : 'samples'}</i>` : ''}</dd></div>
        <div><dt>Log → DOM (median)</dt><dd>${perf.log === null ? 'not run yet' : `${perf.log.toFixed(2)} ms`}${perf.logSamples ? `<i> ${perf.logSamples} ${perf.logSamples === 1 ? 'sample' : 'samples'}</i>` : ''}</dd></div>
        <div><dt>Storage</dt><dd>${escapeHtml(storageLabel())}</dd></div>
        <div><dt>Storage used</dt><dd id="storage-used">…</dd></div>
        <div><dt>Eviction protection</dt><dd id="storage-persist">…</dd></div>
        <div><dt>Data sent</dt><dd>0 bytes</dd></div>
      </dl>
      <p class="fine fine--dim">
        Everything is computed on your device. There is no server, no account and no analytics.
        The only bytes that ever move are the ones the browser caches for offline use.
      </p>
    </section>

    <p class="fine fine--dim page-note">Fuel v${APP_VERSION} · ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'} · ${recipeCount} ${recipeCount === 1 ? 'recipe' : 'recipes'} · ${customCount} custom ${customCount === 1 ? 'food' : 'foods'} stored</p>`;

  bindAutoBackupActions(host);
  if (host.querySelector('#auto-backup')) {
    stopAutoStatus = subscribeAutoBackup(() => {
      if (!host.querySelector('#auto-backup')) {
        stopAutoStatus?.();
        stopAutoStatus = null;
        return;
      }
      repaintAutoBackupCard(host);
      repaintBackupLine(host);
    });
  }
  if (auto.supported && !auto.initialized) {
    void initAutoBackup()
      .then(() => {
        repaintAutoBackupCard(host);
        repaintBackupLine(host);
      })
      .catch(() => undefined);
  }

  const summaryHost = host.querySelector<HTMLElement>('#targets-summary');
  const refreshSummary = () => {
    if (summaryHost) summaryHost.innerHTML = targetsMarkup();
  };

  const profileHost = host.querySelector<HTMLElement>('#profile-form');
  if (profileHost) mountProfileForm(profileHost, refreshSummary);

  host.querySelector<HTMLInputElement>('#manual-toggle')?.addEventListener('change', (event) => {
    setManual((event.target as HTMLInputElement).checked);
    renderSettings(host);
  });

  host.querySelectorAll<HTMLInputElement>('[data-target]').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.target as 'kcal' | 'protein' | 'carbs' | 'fat';
      const value = Number(input.value);
      if (!Number.isFinite(value) || value <= 0) return;
      setManualTargets({ [key]: Math.round(value) } as Partial<{
        kcal: number;
        protein: number;
        carbs: number;
        fat: number;
      }>);
      refreshSummary();
      toast('Target updated');
    });
  });

  host.querySelector('#export')?.addEventListener('click', () => {
    exportJson();
    toast('Backup saved as JSON');
  });
  host.querySelector('#export-csv')?.addEventListener('click', () => {
    exportCsv();
    toast('CSV exported');
  });
  host.querySelector('#import')?.addEventListener('click', importData);
  host.querySelector('#import-csv-tracker')?.addEventListener('click', () => {
    openCsvImportSheet({ onImported: () => renderSettings(host) });
  });
  host.querySelector('#manage-foods')?.addEventListener('click', openFoodsSheet);
  host.querySelector('[data-coach-setup]')?.addEventListener('click', openCoachSetupSheet);

  host.querySelectorAll<HTMLInputElement>('[data-habit]').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.habit as 'waterMl' | 'fastHours';
      const value = Number(input.value);
      if (!Number.isFinite(value)) return;
      updateHabits({ [key]: value });
      input.value = String(getState().settings.habits[key]);
      toast('Habit target updated');
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-budget]').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.budget === 'weekly' ? 'weekly' : 'daily';
      updateHabits({ budgetMode: mode });
      host.querySelectorAll<HTMLButtonElement>('[data-budget]').forEach((option) => {
        option.classList.toggle('is-on', option.dataset.budget === mode);
      });
      toast(mode === 'weekly' ? 'Weekly budget on' : 'Daily target on');
    });
  });

  host.querySelectorAll<HTMLInputElement>('[data-meal-share]').forEach((input) => {
    input.addEventListener('change', () => {
      const values = [...host.querySelectorAll<HTMLInputElement>('[data-meal-share]')].map(
        (field) => Number(field.value) || 0
      );
      updateHabits({ mealSplit: values });
      const next = getState().settings.habits.mealSplit;
      host.querySelectorAll<HTMLInputElement>('[data-meal-share]').forEach((field, index) => {
        field.value = String(next[index]);
      });
      const total = next.reduce((sum, value) => sum + value, 0);
      const totalNode = host.querySelector<HTMLElement>('#split-total');
      if (totalNode) {
        totalNode.textContent = `Meal shares total ${total}%.`;
        totalNode.classList.remove('fine--warn');
      }
      toast('Meal shares updated');
    });
  });

  host.querySelectorAll<HTMLButtonElement>('[data-theme-pref]').forEach((button) => {
    button.addEventListener('click', () => {
      const preference = button.dataset.themePref as ThemePreference;
      setTheme(preference);
      host.querySelectorAll<HTMLButtonElement>('[data-theme-pref]').forEach((option) => {
        option.classList.toggle('is-on', option.dataset.themePref === preference);
      });
      toast(preference === 'system' ? 'Following your device appearance' : `${preference[0].toUpperCase()}${preference.slice(1)} theme on`);
    });
  });

  host.querySelectorAll<HTMLInputElement>('[data-pref]').forEach((input) => {
    input.addEventListener('change', () => {
      const key = input.dataset.pref as 'netCarbs' | 'exerciseCredit';
      updateHabits({ [key]: input.checked });
      refreshSummary();
      toast(key === 'netCarbs' ? 'Carb display updated' : 'Exercise budget updated');
    });
  });

  host.querySelector('#sample')?.addEventListener('click', async () => {
    const date = todayKey();
    const state = getState();
    const hasToday =
      state.entries.some((entry) => entry.date === date) ||
      state.workouts.some((workout) => workout.date === date) ||
      state.weights.some((log) => log.date === date) ||
      state.water.some((log) => log.date === date) ||
      state.strength.some((session) => session.date === date) ||
      state.measurements.some((log) => log.date === date) ||
      state.vitals.some((log) => log.date === date) ||
      state.notes.some((note) => note.date === date);
    if (hasToday) {
      const ok = await confirmSheet({
        title: 'Replace today with a sample day?',
        body: 'Food, training, water, vitals, notes and measurements already logged today will be replaced by the sample entries.',
        confirm: 'Replace today',
      });
      if (!ok) return;
    }
    loadSampleDay(date);
    toast('Sample day loaded');
  });

  host.querySelector('#erase')?.addEventListener('click', async () => {
    const ok = await confirmSheet({
      title: 'Erase all entries?',
      body: 'Every food entry, activity, strength session, water log, fast, weigh-in, measurement, vitals check-in, daily note and planned meal will be deleted. Your profile, targets, custom foods, recipes and plates stay. This cannot be undone.',
      confirm: 'Erase entries',
      danger: true,
    });
    if (!ok) return;
    clearEntries();
    toast(`All entries erased · target ${fmtKcal(targets().kcal)} kcal`);
  });

  host.querySelector('#install')?.addEventListener('click', async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') toast('Installing Fuel');
    if (outcome === 'unavailable') toast('Use your browser menu to add it to the home screen');
  });

  // Storage figures are async; fill them in place and never rebuild the view.
  const usedNode = host.querySelector<HTMLElement>('#storage-used');
  void storageUsage().then((usage) => {
    if (!usedNode || !host.contains(usedNode)) return;
    usedNode.textContent = usage
      ? `${formatBytes(usage.usage)}${usage.quota ? ` of ${formatBytes(usage.quota)}` : ''}`
      : 'not reported';
  });
  const persistNode = host.querySelector<HTMLElement>('#storage-persist');
  if (persistNode) {
    const paint = (status: string | null): void => {
      if (!host.contains(persistNode)) return;
      persistNode.textContent =
        status === 'granted'
          ? 'persistent'
          : status === 'denied'
            ? 'best effort'
            : status === 'unsupported'
              ? 'not supported'
              : 'checking…';
    };
    const known = persistenceStatus();
    if (known) paint(known);
    else void requestPersistence().then(paint);
  }
}
