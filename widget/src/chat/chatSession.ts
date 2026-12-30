import { ChatApi } from './api';
import { Connection, type ConnectionState } from './connection';
import { MessageStore } from './messageStore';
import { Others } from './others';
import { Outbox, type Outgoing } from './outbox';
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

const SYNC_RETRY_MS = 3000;

/** One customer's chat with support. It knows nothing about the screen. */
export class ChatSession {
  state: ConnectionState = 'connecting';
  unread = 0;
  hasOlder = false;
  isLoaded = false;
  isLoadingOlder = false;
  readonly others: Others;

  private readonly tokens: TokenSource;
  private readonly api: ChatApi;
  private readonly connection: Connection;
  private readonly store = new MessageStore();
  private readonly outbox: Outbox;
  private readonly typing: TypingSignal;
  private conversationId: string | null = null;
  private oldestLoadedId: string | undefined;
  /** We have everything up to this message. Set aside while offline, to load what came after. */
  private caughtUpTo: string | null = null;
  private isCaughtUp = false;
  /** Whether the person has the messages on screen. */
  private isWatching = false;
  private hasBeenOpened = false;
  private hasRestored = false;
  private isSyncing = false;
  private shouldSyncAgain = false;
  private syncTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: Options) {
    const { serverUrl, getToken, onUserChanged } = options;
    this.tokens = new TokenSource(getToken, onUserChanged);
    this.api = new ChatApi(serverUrl, this.tokens);
    this.connection = new Connection({ serverUrl, tokens: this.tokens, onState: (state) => this.setState(state) });
    this.others = new Others(() => this.changed());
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
    return this.store.all;
  }

  /** Leaves out a message that is stored already, whose answer is still on its way. */
  get outgoing(): Outgoing[] {
    const stored = new Set(this.store.all.filter((m) => m.senderId === this.myId).map((m) => m.clientMessageId));
    return this.outbox.items.filter((item) => !stored.has(item.clientMessageId));
  }

  connect(): void {
    void this.connection.connect();
  }

  stop(): void {
    clearTimeout(this.syncTimer);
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
    if (this.connection.isOnline) void this.sync();
  }

  async loadOlder(): Promise<void> {
    if (!this.conversationId || this.isLoadingOlder) return;
    this.isLoadingOlder = true;
    this.changed();
    try {
      const page = await this.api.history(this.conversationId, this.oldestLoadedId);
      this.addOlderPage(page);
    } catch {
      // The button stays, so the person can try again.
    }
    this.isLoadingOlder = false;
    this.changed();
  }

  private changed(): void {
    this.options.onChange();
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    if (state === 'online') {
      this.restoreUnsent();
      void this.sync();
    } else {
      if (this.isCaughtUp) this.caughtUpTo = this.store.newestId;
      this.isCaughtUp = false;
      if (!this.isLoaded) this.store.clear(); // there may be a gap after these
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
    this.shouldSyncAgain = this.isSyncing;
    if (this.isSyncing) return;
    this.isSyncing = true;
    clearTimeout(this.syncTimer);
    const shouldLoad = this.hasBeenOpened;
    try {
      const newest = await this.api.newestConversation();
      this.conversationId ??= newest?.id ?? null;
      if (newest?.id === this.conversationId) this.unread = newest?.unreadCount ?? 0;
      if (this.conversationId) {
        await this.join(this.conversationId);
        if (shouldLoad) await this.loadMessages(this.conversationId);
      }
      this.isLoaded ||= shouldLoad;
      this.isCaughtUp = this.connection.isOnline;
      void this.markRead();
    } catch {
      if (this.connection.isOnline) this.syncTimer = setTimeout(() => void this.sync(), SYNC_RETRY_MS);
    }
    this.isSyncing = false;
    this.changed();
    void this.outbox.flush();
    if (this.shouldSyncAgain) void this.sync();
  }

  private async join(conversationId: string): Promise<void> {
    const { presence } = await this.connection.request<{ presence: Presence[] }>('join-conversation', { conversationId });
    this.others.setPresence(presence);
  }

  private async loadMessages(conversationId: string): Promise<void> {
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

  private addOlderPage({ messages, hasMore }: { messages: Message[]; hasMore: boolean }): void {
    this.store.add(messages);
    this.oldestLoadedId = messages[0]?.id ?? this.oldestLoadedId;
    this.hasOlder = hasMore;
  }

  private listen(): void {
    const { connection, store } = this;
    connection.on('new-message', (message) => this.receive(message));
    connection.on('message-delivered', ({ messageId, deliveredAt }) => this.update(() => store.tick(messageId, { deliveredAt })));
    connection.on('message-read', ({ messageId, readAt }) => this.update(() => store.tick(messageId, { readAt })));
    connection.on('conversation-read', ({ conversationId, readBy, readAt }) => this.update(() => {
      if (conversationId !== this.conversationId) return;
      if (readBy === this.myId) this.unread = 0; // read in another tab
      else if (this.myId) store.tickAllRead(this.myId, readAt);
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
    const isNew = !this.store.has(message.id);
    this.store.add([message]);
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
