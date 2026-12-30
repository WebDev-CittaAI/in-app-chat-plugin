import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Outbox, type Outgoing } from '../../src/chat/outbox';
import { ChatProblem } from '../../src/chat/problem';
import type { Message } from '../../src/chat/wire';
import { message } from '../support/fakeServer';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(deliver: (item: Outgoing) => Promise<Message>) {
  const connection = { isOnline: true };
  const sent: string[] = [];
  const calls: Outgoing[] = [];
  const outbox = new Outbox({
    isOnline: () => connection.isOnline,
    deliver: (item) => (calls.push(item), deliver(item)),
    onSent: (m) => void sent.push(m.body),
    onChange: vi.fn(),
  });
  return { outbox, connection, sent, calls };
}
const accept = async ({ body, clientMessageId }: Outgoing) => message({ body, clientMessageId });

it('sends in the order written, one at a time', async () => {
  const { outbox, sent } = setup(async (item) => {
    await new Promise((resolve) => setTimeout(resolve, item.body === 'one' ? 100 : 1));
    return accept(item);
  });
  ['one', 'two', 'three'].forEach((body) => outbox.add(body));
  await vi.advanceTimersByTimeAsync(200);
  expect(sent).toEqual(['one', 'two', 'three']);
  expect(outbox.items).toEqual([]);
});

it('waits while offline, then sends with the same id', async () => {
  const { outbox, connection, sent, calls } = setup(async (item) => {
    if (calls.length > 1) return accept(item);
    connection.isOnline = false; // the connection breaks before the answer
    throw new Error('no answer');
  });
  outbox.add('hello');
  await vi.advanceTimersByTimeAsync(60_000);
  expect([calls.length, outbox.items[0].hasFailed]).toEqual([1, false]);
  connection.isOnline = true;
  await outbox.flush();
  expect(sent).toEqual(['hello']);
  expect(calls[1].clientMessageId).toBe(calls[0].clientMessageId);
});

it('waits as long as the server asks when sending too fast', async () => {
  const { outbox, sent } = setup(async (item) => {
    if (Date.now() < start + 5000) throw new ChatProblem('RATE_LIMITED', 'Slow down', 5000);
    return accept(item);
  });
  const start = Date.now();
  outbox.add('hello');
  await vi.advanceTimersByTimeAsync(4900);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent).toEqual(['hello']);
});

it('says so when a message is refused, and still sends the next one', async () => {
  let isRefusing = true;
  const { outbox, sent } = setup(async (item) => {
    if (item.body === 'bad' && isRefusing) throw new ChatProblem('INVALID', 'No');
    return accept(item);
  });
  outbox.add('bad');
  outbox.add('good');
  await vi.advanceTimersByTimeAsync(10);
  expect(sent).toEqual(['good']);
  expect(outbox.items.map((i) => [i.body, i.hasFailed])).toEqual([['bad', true]]);
  isRefusing = false;
  outbox.retry(outbox.items[0].clientMessageId);
  await vi.advanceTimersByTimeAsync(10);
  expect(sent).toEqual(['good', 'bad']);
});

it('stops after five tries, and the message can be deleted', async () => {
  const { outbox, calls } = setup(async () => {
    throw new ChatProblem('SERVER_ERROR', 'Oops');
  });
  outbox.add('hello');
  await vi.advanceTimersByTimeAsync(60_000);
  expect([calls.length, outbox.items[0].hasFailed]).toEqual([5, true]);
  outbox.discard(outbox.items[0].clientMessageId);
  expect(outbox.items).toEqual([]);
});
