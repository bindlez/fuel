/** A rest countdown that survives tab changes and reloads. No sound, no wake lock. */

export interface RestState {
  /** Epoch milliseconds when the rest ends. */
  endsAt: number;
  /** Chosen rest length in seconds. */
  seconds: number;
  /** What the rest followed, for the label. */
  label: string;
}

const KEY = 'fuel.rest';
const DEFAULT_SECONDS = 90;

export function readRest(): RestState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RestState>;
    if (
      !parsed ||
      typeof parsed.endsAt !== 'number' ||
      !Number.isFinite(parsed.endsAt) ||
      typeof parsed.seconds !== 'number' ||
      !Number.isFinite(parsed.seconds)
    ) {
      return null;
    }
    return {
      endsAt: parsed.endsAt,
      seconds: Math.max(10, Math.min(1_800, Math.round(parsed.seconds))),
      label: typeof parsed.label === 'string' ? parsed.label.slice(0, 60) : 'Set',
    };
  } catch {
    return null;
  }
}

export function startRest(seconds = DEFAULT_SECONDS, label = 'Set'): RestState {
  const safe = Math.max(10, Math.min(1_800, Math.round(seconds)));
  const rest: RestState = {
    endsAt: Date.now() + safe * 1_000,
    seconds: safe,
    label: label.slice(0, 60),
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* private mode: the in-memory timer still works for this render */
  }
  return rest;
}

export function stopRest(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Milliseconds left, never negative. */
export function restRemaining(rest: RestState, now = Date.now()): number {
  return Math.max(0, rest.endsAt - now);
}

/** "1:30" — minutes and seconds, no leading zero on minutes. */
export function restClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1_000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Last chosen length, so the next rest starts where the last one did. */
export function lastRestSeconds(): number {
  return readRest()?.seconds ?? DEFAULT_SECONDS;
}
