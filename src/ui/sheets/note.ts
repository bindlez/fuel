import { dayLabel, todayKey } from '../../lib/date';
import { escapeHtml } from '../../lib/format';
import { noteFor, removeNote, saveNote } from '../../lib/store';
import { confirmSheet, icon, must, openSheet, toast } from '../dom';

/** One short journal note per day, stored with the rest of the diary. */
export function openNoteSheet(options?: { date?: string }): void {
  const date = options?.date ?? todayKey();
  const existing = noteFor(date);
  const { panel, close } = openSheet({ label: 'Daily note', className: 'sheet--note' });

  panel.innerHTML = `
    <header class="sheet__head">
      <div class="sheet__headtext">
        <h2 class="sheet__title">Daily note</h2>
        <p class="sheet__sub">${escapeHtml(dayLabel(date))} · just for you</p>
      </div>
      <button class="iconbtn" type="button" data-close aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sheet__body">
      <form class="note-form" id="note-form">
        <label class="field field--wide">
          <span class="field__label">What is worth remembering?</span>
          <textarea class="field__input note-form__input" id="note-text" name="note" rows="6" maxlength="2000" placeholder="Energy, hunger, a meal worth repeating…">${escapeHtml(existing)}</textarea>
        </label>
        <p class="fine fine--dim">Notes stay on this device and travel with your JSON backup and CSV journal. <span id="note-count">${2000 - existing.length}</span> characters left.</p>
        <div class="row row--end">
          ${existing ? `<button class="btn btn--ghost btn--danger-text" type="button" id="delete-note">Delete note</button>` : ''}
          <button class="btn btn--primary" type="submit">Save note</button>
        </div>
      </form>
    </div>`;

  const form = must<HTMLFormElement>(panel, '#note-form');
  const input = must<HTMLTextAreaElement>(panel, '#note-text');
  const count = must<HTMLElement>(panel, '#note-count');
  input.addEventListener('input', () => {
    count.textContent = String(2000 - input.value.length);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text && !existing) {
      close();
      return;
    }
    saveNote(date, text);
    toast(text ? 'Note saved' : 'Note removed');
    close();
  });

  input.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  panel.querySelector('#delete-note')?.addEventListener('click', async () => {
    const ok = await confirmSheet({
      title: 'Delete this note?',
      body: `${escapeHtml(dayLabel(date))} will have no note. This cannot be undone.`,
      confirm: 'Delete note',
      danger: true,
    });
    if (!ok) return;
    removeNote(date);
    toast('Note removed');
    close();
  });

  requestAnimationFrame(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
}