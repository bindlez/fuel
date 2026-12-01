/** Runtime latency sampling. Real measurements from this session, not estimates. */

const LIMIT = 60;
const searches: number[] = [];
const logs: number[] = [];

export function recordSearch(ms: number): void {
  searches.push(ms);
  if (searches.length > LIMIT) searches.shift();
}

export function recordLog(ms: number): void {
  logs.push(ms);
  if (logs.length > LIMIT) logs.shift();
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function perfSummary(): {
  search: number | null;
  log: number | null;
  searchSamples: number;
  logSamples: number;
  readyMs: number | null;
  loadMs: number | null;
} {
  let readyMs: number | null = null;
  let loadMs: number | null = null;
  try {
    const ready = performance.getEntriesByName('fuel-ready')[0];
    if (ready) readyMs = ready.duration;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav) loadMs = nav.domContentLoadedEventEnd || nav.responseEnd || null;
  } catch {
    loadMs = null;
  }
  return {
    search: median(searches),
    log: median(logs),
    searchSamples: searches.length,
    logSamples: logs.length,
    readyMs,
    loadMs,
  };
}
