import { ChatApi } from './api';
import { Connection, type ConnectionState } from './connection';
import { History } from './history';
import { Others } from './others';
import { Outbox, type Outgoing } from './outbox';
import { notStoredYet, type MessageSource } from './source';
import { Syncer } from './syncer';
import { TokenSource, type GetToken } from './tokens';
import { TypingSignal } from './typingSignal';
import { loadUnsent, saveUnsent } from './unsent';
import type { Conversation, Message, Presence } from './wire';

type Options = {
  serverUrl: string;
  getToken: GetToken;
  /** Something on screen may be different now. */
  onChange: () => void;
  /** Somebody else wrote something new. */
  onIncoming: (message: Message) => void;
  onUserChanged: () => void;
};

/** One customer's chat with support. It knows nothing about the screen. */
export class ChatSession implements MessageSource {
  state: ConnectionState = 'connecting';
  unread = 0;
  readonly others: Others;

  private readonly tokens: TokenSource;
  private readonly api: ChatApi;
  private readonly connection: Connection;
  private readonly history: History;
  private readonly syncer: Syncer;
  private readonly outbox: Outbox;
  private readonly typing: TypingSignal;
  private conversationId: string | null = null;
  /** Whether the person has the messages on screen. */
  private isWatching = false;
  private hasBeenOpened = false;
  private hasRestored = false;

  constructor(private readonly options: Options) {
    const { serverUrl, getToken, onUserChanged } = options;
    this.tokens = new TokenSource({ getToken, onUserChanged, isFor: 'customers' });
    this.api = new ChatApi(serverUrl, this.tokens);
    this.connection = new Connection({ serverUrl, tokens: this.tokens, onState: (state) => this.setState(state) });
    this.others = new Others(() => this.changed());
    this.history = new History(this.api, () => this.changed());
    this.syncer = new Syncer({ work: () => this.sync(), onDone: () => this.synced(), isOnline: () => this.connection.isOnline });
    this.outbox = new Outbox({
      isOnline: () => this.connection.isOnline,
      deliver: (item) => this.deliver(item),
      onSent: (message) => this.receive(message),
      onChange: () => {
        if (this.myId && this.hasRestored) saveUnsent(this.myId, this.outbox.items);
        this.changed();
      },
    });
    this.typing = new TypingSignal((isTyping) => {
      if (this.conversationId) this.connection.notify('typing', { conversationId: this.conversationId, isTyping });
    });
    this.listen();
  }

  get myId(): string | null {
    return this.tokens.userId;
  }

  get messages(): readonly Message[] {
    return this.history.messages;
  }

  get outgoing(): Outgoing[] {
    return notStoredYet(this.outbox.items, this.messages, this.myId);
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

  connect(): void {
    void this.connection.connect();
  }

  stop(): void {
    this.syncer.stop();
    this.typing.stop();
    this.connection.stop();
    if (this.myId) saveUnsent(this.myId, []);
  }

  send(body: string): void {
    this.typing.stop();
    this.outbox.add(body);
  }

  typed(): void {
    this.typing.typed();
  }

  retry(clientMessageId: string): void {
    this.outbox.retry(clientMessageId);
  }

  discard(clientMessageId: string): void {
    this.outbox.discard(clientMessageId);
  }

  /** Call when the messages appear on screen or are hidden, also when the browser tab is. */
  setWatching(isWatching: boolean): void {
    this.isWatching = isWatching;
    if (!isWatching) return;
    this.connect();
    if (this.hasBeenOpened) return void this.markRead();
    this.hasBeenOpened = true; // messages load on first opening, not on every page view
    if (this.connection.isOnline) void this.syncer.run();
  }

  async loadOlder(): Promise<void> {
    if (this.conversationId) await this.history.loadOlder(this.conversationId);
  }

  private changed(): void {
    this.options.onChange();
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    if (state === 'online') {
      this.restoreUnsent();
      void this.syncer.run();
    } else {
      this.history.disconnected();
      this.others.forget();
    }
    this.changed();
  }

  private restoreUnsent(): void {
    if (this.hasRestored || !this.myId) return;
    this.hasRestored = true;
    this.outbox.restore(loadUnsent(this.myId));
  }

  /** Brings everything up to date after connecting. Live events that come meanwhile are kept. */
  private async sync(): Promise<void> {
    const shouldLoad = this.hasBeenOpened;
    const newest = await this.api.newestConversation();
    this.conversationId ??= newest?.id ?? null;
    if (newest?.id === this.conversationId) this.unread = newest?.unreadCount ?? 0;
    if (this.conversationId) {
      await this.join(this.conversationId);
      if (shouldLoad) await this.history.load(this.conversationId);
    }
    this.history.isLoaded ||= shouldLoad;
    this.history.caughtUp(this.connection.isOnline);
    void this.markRead();
  }

  private synced(): void {
    this.changed();
    void this.outbox.flush();
  }

  private async join(conversationId: string): Promise<void> {
    const { presence } = await this.connection.request<{ presence: Presence[] }>('join-conversation', { conversationId });
    this.others.setPresence(presence);
  }

  private listen(): void {
    const { connection, history } = this;
    connection.on('new-message', (message) => this.receive(message));
    connection.on('message-delivered', ({ messageId, deliveredAt }) => this.update(() => history.tick(messageId, { deliveredAt })));
    connection.on('message-read', ({ messageId, readAt }) => this.update(() => history.tick(messageId, { readAt })));
    connection.on('conversation-read', ({ conversationId, readBy, readAt }) => this.update(() => {
      if (conversationId !== this.conversationId) return;
      if (readBy === this.myId) this.unread = 0; // read in another tab
      else if (this.myId) history.tickAllRead(this.myId, readAt);
    }));
    connection.on('conversation-created', (conversation) => void this.adopt(conversation));
    connection.on('participant-joined', ({ conversation, userId }) => {
      if (conversation.id === this.conversationId) this.others.setPresence([{ userId, online: true }]);
    });
    connection.on('user-typing', ({ conversationId, userId, isTyping }) => {
      if (conversationId === this.conversationId && userId !== this.myId) this.others.setTyping(isTyping);
    });
    connection.on('user-presence', (person) => {
      if (person.userId !== this.myId) this.others.setPresence([person]);
    });
  }

  private update(change: () => void): void {
    change();
    this.changed();
  }

  /** The conversation was started just now, here or in another tab. */
  private async adopt({ id }: Conversation): Promise<void> {
    if (this.conversationId) return;
    this.conversationId = id;
    await this.join(id).catch(() => undefined); // only typing and "online" need it
  }

  private receive(message: Message): void {
    this.conversationId ??= message.conversationId;
    if (message.conversationId !== this.conversationId) return;
    const isNew = this.history.receive(message);
    if (isNew && message.senderId !== this.myId) this.receiveFromOther(message);
    this.changed();
  }

  private receiveFromOther(message: Message): void {
    this.others.setTyping(false);
    const isSeen = this.isWatching && this.isLoaded;
    if (!isSeen) this.unread += 1;
    this.connection.notify(isSeen ? 'message-read' : 'message-ack', { messageId: message.id });
    this.options.onIncoming(message);
  }

  private async markRead(): Promise<void> {
    if (!this.isWatching || !this.isLoaded || !this.conversationId || this.unread === 0) return;
    this.unread = 0;
    this.changed();
    await this.api.markRead(this.conversationId).catch(() => undefined); // counted again on reconnect
  }

  private async deliver({ clientMessageId, body }: Outgoing): Promise<Message> {
    if (!this.conversationId) await this.adopt(await this.api.startConversation());
    const payload = { conversationId: this.conversationId, body, clientMessageId };
    return (await this.connection.request<{ message: Message }>('send-message', payload)).message;
  }
}
