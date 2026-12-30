import { Types } from 'mongoose';
import { expect, it } from 'vitest';
import { toChatUser } from '../../src/embed/websiteUser';

const objectId = new Types.ObjectId();

it.each<[string, unknown, string]>([
  ['a number', 5, 'customer:5'],
  ['text', 'abc', 'customer:abc'],
  ['an ObjectId', objectId, `customer:${objectId.toHexString()}`],
])('takes %s as the id', (_name, id, userId) => {
  expect(toChatUser({ id } as never)).toEqual({ userId, role: 'member', name: null });
});

it('makes support staff agents', () => {
  expect(toChatUser({ id: 5, name: ' Ravi ', isSupport: true })).toEqual({ userId: 'support:5', role: 'agent', name: 'Ravi' });
});

// Each of these would otherwise become the same text for everybody.
it.each([undefined, null, '', ' ', NaN, 1.5, true, {}, [], 'x'.repeat(200)])('refuses %o as an id', (id) => {
  expect(() => toChatUser({ id } as never)).toThrow('getUser returned');
});

it.each(['false', 1, null, Promise.resolve(false)])('never guesses who is support staff (%o)', (isSupport) => {
  expect(() => toChatUser({ id: 5, isSupport } as never)).toThrow('isSupport');
});
