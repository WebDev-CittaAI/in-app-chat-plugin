import type { Message } from './wire';

const byTime = (a: Message, b: Message): number =>
  a.createdAt === b.createdAt ? compare(a.id, b.id) : compare(a.createdAt, b.createdAt);
const compare = (a: string, b: string): number => (a < b ? -1 : Number(a > b));

/** The messages the server knows, each one once, oldest first. They can arrive in any order. */
export class MessageStore {
  private readonly byId = new Map<string, Message>();
  private sorted: Message[] | null = [];

  get all(): readonly Message[] {
    this.sorted ??= [...this.byId.values()].sort(byTime);
    return this.sorted;
  }

  get newestId(): string | null {
    return this.all.at(-1)?.id ?? null;
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  add(messages: Message[]): void {
    for (const message of messages) {
      const known = this.byId.get(message.id);
      // An older copy may arrive late. A tick that was shown must not disappear.
      const { deliveredAt = null, readAt = null } = known ?? {};
      this.byId.set(message.id, {
        ...message,
        deliveredAt: message.deliveredAt ?? deliveredAt,
        readAt: message.readAt ?? readAt,
      });
    }
    this.sorted = null;
  }

  tick(id: string, receipt: Partial<Pick<Message, 'deliveredAt' | 'readAt'>>): void {
    const message = this.byId.get(id);
    if (message) this.add([{ ...message, ...receipt }]);
  }

  /** The other side opened the conversation: everything I sent until then is read. */
  tickAllRead(senderId: string, readAt: string): void {
    const read = this.all.filter((m) => m.senderId === senderId && !m.readAt && m.createdAt <= readAt);
    this.add(read.map((message) => ({ ...message, readAt })));
  }

  clear(): void {
    this.byId.clear();
    this.sorted = [];
  }
}
