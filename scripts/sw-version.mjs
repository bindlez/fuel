import { createHash } from 'node:crypto';

/**
 * Cache names must change when any precached byte changes: hashed JS/CSS
 * chunk names cover code and styles, while shell contents cover index.html,
 * the manifest, icons and the worker itself.
 */
export function serviceWorkerVersion(fileNames, shellContents = []) {
  const hash = createHash('sha256');
  for (const file of [...new Set(fileNames)].sort()) hash.update(file).update('\n');
  for (const content of shellContents) hash.update(content).update('\n');
  return hash.digest('hex').slice(0, 10);
}
