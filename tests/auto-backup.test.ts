import { describe, expect, test } from 'bun:test';
import {
  backupFileName,
  writeBackupFile,
  type BackupDirectoryHandle,
} from '../src/lib/auto-backup';
import { backupJson } from '../src/lib/export';
import { flush } from '../src/lib/db';
import {
  emptyState,
  hydrate,
  markExported,
  subscribe,
  subscribeCommits,
  updateHabits,
} from '../src/lib/store';

function folderThatWrites(files: Map<string, string>) {
  const closes: string[] = [];
  const folder: BackupDirectoryHandle = {
    name: 'Fuel backups',
    kind: 'directory',
    async getFileHandle(name, options) {
      expect(options).toEqual({ create: true });
      return {
        async createWritable() {
          return {
            async write(data) {
              files.set(name, typeof data === 'string' ? data : await data.text());
            },
            async close() {
              closes.push(name);
            },
            async abort() {
              throw new Error('abort should not run');
            },
          };
        },
      };
    },
  };
  return { folder, closes };
}

describe('automatic local backup', () => {
  test('uses one dated JSON file per local day', () => {
    expect(backupFileName('2026-12-11')).toBe('fuel-2026-12-11.json');
    expect(backupFileName('2026-12-11')).toBe(backupFileName('2026-12-11'));
  });

  test('writes in place and closes the file', async () => {
    const files = new Map<string, string>();
    const { folder, closes } = folderThatWrites(files);

    await writeBackupFile(folder, '{"version":1}', 'fuel-2026-12-11.json');
    await writeBackupFile(folder, '{"version":2}', 'fuel-2026-12-11.json');

    expect(files.get('fuel-2026-12-11.json')).toBe('{"version":2}');
    expect(closes).toEqual(['fuel-2026-12-11.json', 'fuel-2026-12-11.json']);
  });

  test('aborts a failed write and rejects', async () => {
    let aborted = false;
    let closed = false;
    const folder: BackupDirectoryHandle = {
      name: 'Fuel backups',
      kind: 'directory',
      async getFileHandle() {
        return {
          async createWritable() {
            return {
              async write() {
                throw new Error('disk full');
              },
              async close() {
                closed = true;
              },
              async abort() {
                aborted = true;
              },
            };
          },
        };
      },
    };

    await expect(writeBackupFile(folder, '{}')).rejects.toThrow('disk full');
    expect(aborted).toBe(true);
    expect(closed).toBe(false);
  });

  test('shares the manual export shape and omits local coach data', () => {
    const state = emptyState();
    state.settings.coach.medicalCaution = true;
    state.customFoods = [
      {
        id: 'custom-test',
        name: 'Test food',
        kcal: 100,
        p: 1,
        c: 2,
        f: 3,
        fiber: 1,
        sg: 100,
        sl: '100 g',
        cat: 'snacks',
        restrictions: { diet: 'vegan', allergens: { gluten: 'free' } },
      },
    ];
    state.recipes = [
      {
        id: 'recipe-test',
        name: 'Test recipe',
        servings: 1,
        ingredients: [{ foodId: 'banana', grams: 100 }],
        createdAt: 0,
        restrictionTrust: 'complete',
      },
    ];
    const parsed = JSON.parse(backupJson(state, new Date('2026-12-11T10:00:00Z'))) as {
      app: string;
      version: number;
      exportedAt: string;
      state: {
        entries: unknown[];
        customFoods: { restrictions?: unknown }[];
        recipes: { restrictionTrust?: unknown }[];
        settings: { coach?: unknown; profile?: unknown };
      };
    };

    expect(parsed.app).toBe('fuel');
    expect(parsed.version).toBe(3);
    expect(parsed.exportedAt).toBe('2026-12-11T10:00:00.000Z');
    expect(parsed.state.entries).toEqual([]);
    expect(parsed.state.settings.profile).toBeDefined();
    expect(parsed.state.settings.coach).toBeUndefined();
    expect(parsed.state.customFoods[0].restrictions).toBeUndefined();
    expect(parsed.state.recipes[0].restrictionTrust).toBeUndefined();
  });

  test('silent setting changes still wake background commits', () => {
    hydrate(emptyState());
    let commits = 0;
    const off = subscribeCommits(() => {
      commits++;
    });

    // Settings changes are deliberately silent so the form is not rebuilt.
    updateHabits({ netCarbs: true });
    off();

    expect(commits).toBe(1);
    hydrate(emptyState());
    flush();
  });

  test('a silent export mark wakes backups without rebuilding the UI', () => {
    hydrate(emptyState());
    let views = 0;
    let commits = 0;
    const offView = subscribe(() => {
      views++;
    });
    const offCommit = subscribeCommits(() => {
      commits++;
    });

    markExported({ silent: true });
    offView();
    offCommit();

    expect(views).toBe(0);
    expect(commits).toBe(1);
    hydrate(emptyState());
    flush();
  });
});
