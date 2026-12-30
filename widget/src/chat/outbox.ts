import { canWorkLater, toProblem } from './problem';
import type { Message } from './wire';

export type Outgoing = {
  clientMessageId: string;
  body: string;
  createdAt: string;
  /** We stopped trying. The person can retry or delete it. */
  hasFailed: boolean;
};

type Options = {
  isOnline: () => boolean;
  /** Must be safe to repeat for the same `clientMessageId`. */
  deliver: (item: Outgoing) => Promise<Message>;
  onSent: (message: Message) => void;
  onChange: () => void;
};

const RETRY_MS = 2000;
const MAX_TRIES = 5;
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Messages on their way, sent one by one so they arrive in the order they were written. Every try
 * uses the same id, so the server stores a message once even if its answer got lost.
 */
export class Outbox {
  items: Outgoing[] = [];
  private isBusy = false;

  constructor(private readonly options: Options) {}

  add(body: string): void {
    const item = { clientMessageId: newId(), body, createdAt: new Date().toISOString(), hasFailed: false };
    this.items = [...this.items, item];
    this.options.onChange();
    void this.flush();
  }

  /** Messages from the page before this one come first. */
  restore(items: Outgoing[]): void {
    this.items = [...items, ...this.items];
    this.options.onChange();
  }

  retry(clientMessageId: string): void {
    this.change(clientMessageId, { hasFailed: false });
    void this.flush();
  }

  discard(clientMessageId: string): void {
    this.items = this.items.filter((item) => item.clientMessageId !== clientMessageId);
    this.options.onChange();
  }

  /** Sends what is waiting. While offline it does nothing: call it again when connected. */
  async flush(): Promise<void> {
    if (this.isBusy) return;
    this.isBusy = true;
    let tries = 0;
    for (let item = this.next(); item; item = this.next()) {
      tries += 1;
      const isDone = await this.send(item, tries);
      if (isDone) tries = 0;
    }
    this.isBusy = false;
  }

  private next(): Outgoing | undefined {
    return this.options.isOnline() ? this.items.find((item) => !item.hasFailed) : undefined;
  }

  private async send(item: Outgoing, tries: number): Promise<boolean> {
    try {
      const message = await this.options.deliver(item);
      this.items = this.items.filter((other) => other.clientMessageId !== item.clientMessageId);
      this.options.onSent(message);
      this.options.onChange();
      return true;
    } catch (err) {
      const problem = toProblem(err);
      if (!this.options.isOnline()) return true; // sent again after reconnecting
      if (canWorkLater(problem) && tries < MAX_TRIES) {
        await wait(Math.max(RETRY_MS, problem.retryAfterMs));
        return false;
      }
      this.change(item.clientMessageId, { hasFailed: true });
      return true;
    }
  }

  private change(clientMessageId: string, changes: Partial<Outgoing>): void {
    this.items = this.items.map((item) => (item.clientMessageId === clientMessageId ? { ...item, ...changes } : item));
    this.options.onChange();
  }
}

const ID_BYTES = 16;
/** Not `crypto.randomUUID`, which is missing on http pages other than localhost. */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
