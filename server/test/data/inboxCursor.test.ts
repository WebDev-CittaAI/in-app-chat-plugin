import { describe, expect, it } from 'vitest';
import { decodeInboxCursor, encodeInboxCursor } from '../../src/data/inboxCursor';

describe('inbox cursor', () => {
  it('survives a round trip', () => {
    const position = { lastActivityAt: new Date('2026-12-30T10:00:00.123Z'), id: 'a'.repeat(24) };
    expect(decodeInboxCursor(encodeInboxCursor(position))).toEqual(position);
  });

  it.each(['', '_', 'abc', `1_${'z'.repeat(24)}`, `x_${'a'.repeat(24)}`, `1_${'a'.repeat(24)}_2`, `99999999999999999999_${'a'.repeat(24)}`])(
    'refuses %o', (cursor) => expect(decodeInboxCursor(cursor)).toBeNull());
});
