import { describe, expect, test } from 'bun:test';
import {
  BackupParseError,
  MAX_BACKUP_BYTES,
  parseBackup,
} from '../src/lib/backup-import';

describe('backup import parsing', () => {
  test('accepts a wrapped export and a bare state', () => {
    expect(parseBackup(JSON.stringify({ state: { entries: [] } }), 20)).toEqual({ entries: [] });
    expect(parseBackup(JSON.stringify({ entries: [{ id: 'a' }] }), 20)).toEqual({
      entries: [{ id: 'a' }],
    });
  });

  test('rejects malformed JSON and non-Fuel payloads', () => {
    expect(() => parseBackup('{', 10)).toThrow(BackupParseError);
    expect(() => parseBackup('{}', 10)).toThrow(BackupParseError);
    expect(() => parseBackup('{"state":null}', 10)).toThrow(BackupParseError);
    expect(() => parseBackup('{"entries":{}}', 10)).toThrow(BackupParseError);
  });

  test('rejects a file over the ceiling before parsing', () => {
    try {
      parseBackup(JSON.stringify({ entries: [] }), MAX_BACKUP_BYTES + 1);
      throw new Error('expected a size failure');
    } catch (error) {
      expect(error).toBeInstanceOf(BackupParseError);
      expect((error as BackupParseError).code).toBe('too-large');
    }
  });
});
