export type Tab = 'today' | 'plan' | 'train' | 'progress' | 'settings';

export function isTab(value: unknown): value is Tab {
  return (
    value === 'today' ||
    value === 'plan' ||
    value === 'train' ||
    value === 'progress' ||
    value === 'settings'
  );
}

const loaders = {
  plan: () => import('../views/plan'),
  train: () => import('../views/train'),
  progress: () => import('../views/progress'),
  settings: () => import('../views/settings'),
} satisfies Record<Exclude<Tab, 'today'>, () => Promise<unknown>>;

/** Warm a route on intent. A failed preload is retried by the route render. */
export function preloadRoute(next: Tab): void {
  if (!isTab(next) || next === 'today') return;
  void loaders[next]().catch(() => undefined);
}
