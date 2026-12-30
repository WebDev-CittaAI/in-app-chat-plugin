import type { ConnectionState } from './connection';
import type { Outgoing } from './outbox';
import type { Message } from './wire';

/** One conversation, as the screen sees it. */
export type MessageSource = {
  readonly myId: string | null;
  readonly state: ConnectionState;
  readonly messages: readonly Message[];
  readonly outgoing: Outgoing[];
  readonly isLoaded: boolean;
  readonly hasOlder: boolean;
  readonly isLoadingOlder: boolean;
  readonly others: { readonly isTyping: boolean };
  loadOlder(): Promise<void>;
  retry(clientMessageId: string): void;
  discard(clientMessageId: string): void;
};

/** Leaves out a message that is stored already, whose answer is still on its way. */
export function notStoredYet(items: Outgoing[], stored: readonly Message[], myId: string | null): Outgoing[] {
  const ids = new Set(stored.filter((m) => m.senderId === myId).map((m) => m.clientMessageId));
  return items.filter((item) => !ids.has(item.clientMessageId));
}
