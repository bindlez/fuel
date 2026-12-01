import { todayKey } from '../lib/date';
import { clearEntries, getState, importState, loadSampleDay, setManual, setManualTargets, targets } from '../lib/store';
import { storageLabel } from '../lib/db';
import { perfSummary } from '../lib/perf';
import { escapeHtml, kcal as fmtKcal } from '../lib/format';
import { canInstall, isStandalone, promptInstall } from '../lib/install';
import { confirmSheet, icon, toast } from '../ui/dom';
import { mountProfileForm, targetsMarkup } from '../ui/profile-form';

function exportData(): void {
  const state = getState();
  const payload = {
    app: 'fuel',
    version: 1,
    exportedAt: new Date().toISOString(),
    state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `fuel-${todayKey()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Data exported as JSON');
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
    const reader = new FileReader();
    reader.onload = async () => {
      input.remove();
      try {
        const parsed = JSON.parse(String(reader.result)) as { state?: unknown } | unknown;
        const payload =
          parsed && typeof parsed === 'object' && 'state' in parsed
            ? (parsed as { state: unknown }).state
            : parsed;
        const entries = (payload as { entries?: unknown } | null)?.entries;
        if (!payload || typeof payload !== 'object' || !Array.isArray(entries)) {
          throw new Error('not a Fuel export');
        }
        const count = entries.length;
        const ok = await confirmSheet({
          title: 'Replace your data?',
          body: `This file contains ${count} food ${count === 1 ? 'entry' : 'entries'}. Importing replaces everything currently stored on this device.`,
          confirm: 'Import and replace',
        });
        if (!ok) return;
        importState(payload);
        toast('Data imported');
      } catch {
        toast('That file is not a Fuel export');
      }
    };
    reader.readAsText(file);
  });
  input.click();
}

export function renderSettings(host: HTMLElement): void {
  const state = getState();
  const manual = state.settings.manual;
  const current = targets();
  const perf = perfSummary();
  const firstRender = perf.readyMs ?? perf.loadMs;
  const entryCount = state.entries.length;
  const recipeCount = state.recipes.length;
  const installed = isStandalone();
  const installable = canInstall();

  host.innerHTML = `
    <header class="head">
      <div class="head__line">
        <h1 class="head__title">Settings</h1>
        <span class="chip chip--static">v1.0</span>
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
               <label class="field"><span class="field__label">Carbs g</span><input class="field__input" type="number" inputmode="numeric" min="0" max="900" step="1" value="${current.carbs}" data-target="carbs" /></label>
               <label class="field"><span class="field__label">Fat g</span><input class="field__input" type="number" inputmode="numeric" min="0" max="300" step="1" value="${current.fat}" data-target="fat" /></label>
             </div>
             <p class="fine fine--dim">Manual mode ignores your profile. Turn it off to go back to automatic targets.</p>`
          : ''
      }
      <p class="fine fine--dim">Targets are a starting point. Adjust from real weekly results, not daily noise.</p>
    </section>

    <section class="card" aria-label="Your details">
      <div class="card__head"><h2 class="card__title">Your details</h2></div>
      <div id="profile-form"></div>
    </section>

    <section class="card" aria-label="Data">
      <div class="card__head"><h2 class="card__title">Data</h2><span class="card__meta">on this device only</span></div>
      <div class="settings-actions">
        <button class="btn btn--ghost" type="button" id="export">${icon('download', 16)} Export JSON</button>
        <button class="btn btn--ghost" type="button" id="import">${icon('upload', 16)} Import</button>
        <button class="btn btn--ghost" type="button" id="sample">Load sample day</button>
        <button class="btn btn--ghost btn--danger-text" type="button" id="erase">${icon('trash', 16)} Erase entries</button>
      </div>
      <p class="fine fine--dim">
        No account exists, so this file is your backup and your portability. Import it on any
        device to pick up where you left off.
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
        <div><dt>Network requests</dt><dd>0</dd></div>
      </dl>
      <p class="fine fine--dim">
        Everything is computed on your device. There is no server, no account and no analytics.
        The only bytes that ever move are the ones the browser caches for offline use.
      </p>
    </section>

    <p class="fine fine--dim page-note">Fuel v1.0 · ${entryCount} ${entryCount === 1 ? 'entry' : 'entries'} · ${recipeCount} ${recipeCount === 1 ? 'recipe' : 'recipes'} stored</p>`;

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

  host.querySelector('#export')?.addEventListener('click', exportData);
  host.querySelector('#import')?.addEventListener('click', importData);

  host.querySelector('#sample')?.addEventListener('click', async () => {
    const date = todayKey();
    const state = getState();
    const hasToday =
      state.entries.some((entry) => entry.date === date) ||
      state.workouts.some((workout) => workout.date === date);
    if (hasToday) {
      const ok = await confirmSheet({
        title: 'Replace today with a sample day?',
        body: 'Everything already logged today will be replaced by the sample entries.',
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
      body: 'Every food entry, activity and weigh-in will be deleted. Your profile, targets, custom foods and recipes stay. This cannot be undone.',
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
}
