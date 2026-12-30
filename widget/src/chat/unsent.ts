import type { Outgoing } from './outbox';

const KEY = 'in-app-chat:unsent';
type Stored = { userId: string; items: Outgoing[] };

/**
 * Keeps messages on their way when the person goes to another page of the website before they are
 * sent. Only in this browser tab, only until they are sent, and only for the person who wrote
 * them. Some browsers forbid storage: then such a message is lost with the page.
 */
export function saveUnsent(userId: string, items: Outgoing[]): void {
  try {
    if (items.length === 0) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify({ userId, items } satisfies Stored));
  } catch {
    // See above.
  }
}

export function loadUnsent(userId: string): Outgoing[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Stored | null;
    if (stored?.userId === userId) return stored.items;
    sessionStorage.removeItem(KEY);
  } catch {
    // See above.
  }
  return [];
}
