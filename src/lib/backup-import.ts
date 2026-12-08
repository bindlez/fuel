/** Parse a user-selected Fuel backup without letting a malformed file into state. */

export const MAX_BACKUP_BYTES = 25 * 1024 * 1024;

export type BackupParseCode = 'too-large' | 'invalid';

export class BackupParseError extends Error {
  readonly code: BackupParseCode;

  constructor(code: BackupParseCode) {
    super(code);
    this.name = 'BackupParseError';
    this.code = code;
  }
}

/**
 * Accept the wrapped export shape (`{ state: ... }`) or a bare state object.
 * A valid Fuel state must at least carry an entries array; `migrate()` then
 * sanitizes every record before anything is written.
 */
export function parseBackup(text: string, byteLength: number): Record<string, unknown> {
  if (!Number.isFinite(byteLength) || byteLength > MAX_BACKUP_BYTES) {
    throw new BackupParseError('too-large');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupParseError('invalid');
  }

  const payload =
    parsed && typeof parsed === 'object' && 'state' in parsed
      ? (parsed as { state: unknown }).state
      : parsed;

  if (
    !payload ||
    typeof payload !== 'object' ||
    !Array.isArray((payload as { entries?: unknown }).entries)
  ) {
    throw new BackupParseError('invalid');
  }

  return payload as Record<string, unknown>;
}
