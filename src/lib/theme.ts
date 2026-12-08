/**
 * Appearance. The palette is a token swap; "system" follows the OS and is the
 * default. The choice is a device preference, not diary data.
 */

export type ThemePreference = 'system' | 'dark' | 'light';

// public/theme-init.js reads the same key before modules load. Keep the two in
// sync: moving this key would otherwise flash the wrong theme on launch.
const KEY = 'fuel.theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';
let watchingSystem = false;

export function readTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {
    /* private mode: fall back to the OS */
  }
  return 'system';
}

/** Keep the browser/PWA chrome in step with the rendered palette. */
function syncThemeColor(preference: ThemePreference): void {
  const light =
    preference === 'light' ||
    (preference === 'system' && window.matchMedia(LIGHT_QUERY).matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f6f7f3' : '#08090a');
}

/** Apply the saved preference. "system" removes the override entirely. */
export function applyTheme(preference: ThemePreference = readTheme()): void {
  const root = document.documentElement;
  if (preference === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', preference);
  root.style.colorScheme = preference === 'light' ? 'light' : preference === 'dark' ? 'dark' : '';
  syncThemeColor(preference);
  if (!watchingSystem) {
    watchingSystem = true;
    window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
      if (readTheme() === 'system') applyTheme('system');
    });
  }
}

export function setTheme(preference: ThemePreference): void {
  try {
    localStorage.setItem(KEY, preference);
  } catch {
    /* the visual change still applies for this visit */
  }
  applyTheme(preference);
}
