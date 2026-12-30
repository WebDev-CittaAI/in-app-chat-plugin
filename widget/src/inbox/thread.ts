import type { ChatApi } from '../chat/api';
import type { Connection, ConnectionState } from '../chat/connection';
import { History } from '../chat/history';
import { Others } from '../chat/others';
import { Outbox, type Outgoing } from '../chat/outbox';
import { notStoredYet, type MessageSource } from '../chat/source';
import { Syncer } from '../chat/syncer';
import { TypingSignal } from '../chat/typingSignal';
import type { Conversation, InboxItem, Message, Participant, Presence } from '../chat/wire';
import { latestPeople, takesPart } from './conversationList';

type Options = {
  conversation: Conversation;
  api: ChatApi;
  connection: Connection;
  me: () => string | null;
  state: () => ConnectionState;
  onChange: () => void;
  /** The newest state of this conversation, from the server. */
  onLoaded: (item: InboxItem) => void;
  /** I took this conversation. */
  onJoined: (conversation: Conversation) => void;
  /** I sent a message. */
  onSent: (message: Message) => void;
  /** Messages are loaded, or I joined: they may count as read now. */
  onReady: () => void;
};

/** One conversation an agent has opened. It stays when they open another, with what they wrote. */
export class Thread implements MessageSource {
  readonly history: History;
  /** Whether the customer is online, and whether anybody is typing. */
  readonly others: Others;
  draft = '';
  isJoining = false;
  hasJoinFailed = false;
  private conversation: Conversation;
  private isOpen = false;
  private readonly outbox: Outbox;
  private readonly typing: TypingSignal;
  private readonly syncer: Syncer;

  constructor(private readonly options: Options) {
    const { api, connection, onChange } = options;
    this.conversation = options.conversation;
    const isOnline = () => connection.isOnline;
    this.history = new History(api, onChange);
    this.others = new Others(onChange);
    this.outbox = new Outbox({ isOnline, deliver: (item) => this.deliver(item), onSent: (message) => this.sent(message), onChange });
    this.typing = new TypingSignal((isTyping) => connection.notify('typing', { conversationId: this.id, isTyping }));
    this.syncer = new Syncer({ isOnline, work: () => this.sync(), onDone: () => this.synced() });
  }

  get id(): string {
    return this.conversation.id;
  }

  get customer(): Participant | undefined {
    return this.conversation.participants.find((p) => p.role === 'member');
  }

  get agents(): Participant[] {
    return this.conversation.participants.filter((p) => p.role !== 'member');
  }

  get isJoined(): boolean {
    return takesPart(this.conversation, this.myId);
  }

  get myId(): string | null {
    return this.options.me();
  }

  get state(): ConnectionState {
    return this.options.state();
  }

  get messages(): readonly Message[] {
    return this.history.messages;
  }

  get outgoing(): Outgoing[] {
    return notStoredYet(this.outbox.items, this.messages, this.myId);
  }

  /** Something the agent wrote is not stored by the server yet. */
  get hasUnsent(): boolean {
    return this.outbox.items.length > 0;
  }

  get isLoaded(): boolean {
    return this.history.isLoaded;
  }

  get hasOlder(): boolean {
    return this.history.hasOlder;
  }

  get isLoadingOlder(): boolean {
    return this.history.isLoadingOlder;
  }

  open(): void {
    this.isOpen = true;
    if (this.options.connection.isOnline) void this.syncer.run();
  }

  close(): void {
    this.isOpen = false;
    this.typing.stop();
    this.options.connection.notify('leave-conversation', { conversationId: this.id });
    this.others.forget();
  }

  connected(): void {
    if (this.isOpen) void this.syncer.run();
    else void this.outbox.flush();
  }

  disconnected(): void {
    this.history.disconnected();
    this.others.forget();
  }

  stop(): void {
    this.syncer.stop();
    this.typing.stop();
    this.others.forget();
  }

  /** Takes the conversation, so that the agent can reply. The customer sees who joined. */
  async join(): Promise<void> {
    if (this.isJoining || this.isJoined) return;
    this.isJoining = true;
    this.hasJoinFailed = false;
    this.options.onChange();
    try {
      const conversation = await this.options.api.takePart(this.id);
      this.update(conversation);
      this.options.onJoined(conversation);
      await this.enter(); // again, because typing is only for people who take part
    } catch {
      this.hasJoinFailed = !this.isJoined;
    }
    this.isJoining = false;
    this.options.onReady();
  }

  update(conversation: Conversation): void {
    this.conversation = { ...conversation, participants: latestPeople(this.conversation, conversation) };
    this.options.onChange();
  }

  /** Returns whether the message is new here. */
  receive(message: Message): boolean {
    if (message.senderId !== this.myId) this.others.setTyping(false);
    return this.history.receive(message);
  }

  setPresence(person: Presence): void {
    if (this.isOpen && person.userId === this.customer?.userId) this.others.setPresence([person]);
  }

  setTyping(isTyping: boolean): void {
    if (this.isOpen) this.others.setTyping(isTyping);
  }

  send(body: string): void {
    this.draft = '';
    this.typing.stop();
    this.outbox.add(body);
  }

  typed(draft: string): void {
    this.draft = draft;
    if (draft.trim()) this.typing.typed();
  }

  retry(clientMessageId: string): void {
    this.outbox.retry(clientMessageId);
  }

  discard(clientMessageId: string): void {
    this.outbox.discard(clientMessageId);
  }

  loadOlder(): Promise<void> {
    return this.history.loadOlder(this.id);
  }

  /** The room first, then the messages, so nothing falls in between. */
  private async sync(): Promise<void> {
    await this.enter();
    const item = await this.options.api.conversation(this.id);
    this.update(item);
    this.options.onLoaded(item);
    await this.history.load(this.id);
    this.history.isLoaded = true;
    this.history.caughtUp(this.options.connection.isOnline);
  }

  private synced(): void {
    this.options.onReady();
    void this.outbox.flush();
  }

  private async enter(): Promise<void> {
    if (!this.isOpen) return;
    const payload = { conversationId: this.id };
    const { presence } = await this.options.connection.request<{ presence: Presence[] }>('join-conversation', payload);
    presence.forEach((person) => this.setPresence(person));
  }

  private async deliver({ clientMessageId, body }: Outgoing): Promise<Message> {
    const payload = { conversationId: this.id, body, clientMessageId };
    return (await this.options.connection.request<{ message: Message }>('send-message', payload)).message;
  }

  private sent(message: Message): void {
    this.history.receive(message);
    this.options.onSent(message);
  }
}
