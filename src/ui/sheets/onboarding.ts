import { todayKey } from '../../lib/date';
import { getState, loadSampleDay, setOnboarded } from '../../lib/store';
import { icon, must, openSheet, toast } from '../dom';
import { mountProfileForm, targetsMarkup } from '../profile-form';

export function openOnboarding(): void {
  const { panel, close } = openSheet({
    label: 'Set up Fuel',
    className: 'sheet--onboard',
    // Dismissing setup (Escape or backdrop) must not make it reappear every launch.
    onClose: () => {
      if (!getState().onboarded) setOnboarded(true);
    },
  });
  panel.innerHTML = `
    <div class="onboard">
      <div class="onboard__scroll">
        <header class="onboard__head">
          <div class="wordmark">FUEL<span>.</span></div>
          <h2 class="onboard__title">Know your number.<br />Then beat it.</h2>
          <p class="onboard__copy">
            Calorie and training tracking that lives entirely on your device. No account,
            no sync wait, no network. Two taps to log.
          </p>
        </header>
        <div class="onboard__form" id="onboard-form"></div>
        <div id="onboard-targets"></div>
        <p class="fine fine--dim onboard__privacy">
          ${icon('info', 13)} Your data never leaves this device. Export it any time from Settings.
        </p>
      </div>
      <div class="onboard__actions">
        <button class="btn btn--primary btn--block" type="button" id="start">Start tracking</button>
        <div class="onboard__secondary">
          <button class="linkbtn" type="button" id="sample">Explore with a sample day</button>
          <button class="linkbtn linkbtn--dim" type="button" id="skip">Set up later</button>
        </div>
      </div>
    </div>`;

  const formHost = must<HTMLElement>(panel, '#onboard-form');
  const targetHost = must<HTMLElement>(panel, '#onboard-targets');

  const refresh = () => {
    targetHost.innerHTML = targetsMarkup();
  };
  mountProfileForm(formHost, refresh);
  refresh();

  panel.querySelector('#start')?.addEventListener('click', () => {
    setOnboarded(true);
    close();
    toast('Target set. Log your first meal.');
  });

  panel.querySelector('#sample')?.addEventListener('click', () => {
    loadSampleDay(todayKey());
    setOnboarded(true);
    close();
    toast('Sample day loaded — clear it in Settings → Data.');
  });

  panel.querySelector('#skip')?.addEventListener('click', () => {
    setOnboarded(true);
    close();
  });
}
