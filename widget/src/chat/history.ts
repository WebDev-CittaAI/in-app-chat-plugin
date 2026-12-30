import type { ChatApi, Page } from './api';
import { MessageStore } from './messageStore';
import type { Message } from './wire';

/** The messages of one conversation: the newest ones, older ones on request, and no gaps. */
export class History {
  hasOlder = false;
  isLoaded = false;
  isLoadingOlder = false;
  private readonly store = new MessageStore();
  private oldestLoadedId: string | undefined;
  /** We have everything up to this message. Set aside while offline, to load what came after. */
  private caughtUpTo: string | null = null;
  private isCaughtUp = false;

  constructor(
    private readonly api: ChatApi,
    private readonly onChange: () => void,
  ) {}

  get messages(): readonly Message[] {
    return this.store.all;
  }

  /** Returns whether the message is new here. */
  receive(message: Message): boolean {
    const isNew = !this.store.has(message.id);
    this.store.add([message]);
    return isNew;
  }

  tick(messageId: string, receipt: { deliveredAt?: string; readAt?: string }): void {
    this.store.tick(messageId, receipt);
  }

  tickAllRead(senderId: string, readAt: string): void {
    this.store.tickAllRead(senderId, readAt);
  }

  /** The newest messages, and everything missed since the last time we were up to date. */
  async load(conversationId: string): Promise<void> {
    for (let after = this.isLoaded ? this.caughtUpTo : null; after; ) {
      const { messages, hasMore } = await this.api.missedSince(conversationId, after);
      this.store.add(messages);
      after = hasMore ? messages[messages.length - 1].id : null;
    }
    // Also when nothing was missed: the ticks on the newest messages may have changed.
    const page = await this.api.history(conversationId);
    if (this.isLoaded && this.oldestLoadedId) this.store.add(page.messages);
    else this.addOlderPage(page);
  }

  async loadOlder(conversationId: string): Promise<void> {
    if (this.isLoadingOlder) return;
    this.isLoadingOlder = true;
    this.onChange();
    try {
      this.addOlderPage(await this.api.history(conversationId, this.oldestLoadedId));
    } catch {
      // The button stays, so the person can try again.
    }
    this.isLoadingOlder = false;
    this.onChange();
  }

  /** From here on live events keep it complete, as long as the connection holds. */
  caughtUp(isOnline: boolean): void {
    this.isCaughtUp = isOnline;
  }

  disconnected(): void {
    if (this.isCaughtUp) this.caughtUpTo = this.store.newestId;
    this.isCaughtUp = false;
    if (!this.isLoaded) this.store.clear(); // there may be a gap after these
  }

  private addOlderPage({ messages, hasMore }: Page): void {
    this.store.add(messages);
    this.oldestLoadedId = messages[0]?.id ?? this.oldestLoadedId;
    this.hasOlder = hasMore;
  }
}
