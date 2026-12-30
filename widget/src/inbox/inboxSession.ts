import { ChatApi } from '../chat/api';
import { Connection, type ConnectionState } from '../chat/connection';
import { Syncer } from '../chat/syncer';
import { TokenSource, type GetToken } from '../chat/tokens';
import type { Conversation, Filter, Message } from '../chat/wire';
import { ConversationList, FILTERS, isWaiting, takesPart } from './conversationList';
import { Thread } from './thread';

type Options = {
  serverUrl: string;
  getToken: GetToken;
  /** Something on screen may be different now. */
  onChange: () => void;
  /** A customer wrote something new, and it is not a colleague's chat. */
  onIncoming: (message: Message) => void;
  onUserChanged: () => void;
};

const EVENTS = [
  'new-message', 'message-delivered', 'message-read', 'conversation-read', 'conversation-created', 'participant-joined',
] as const;

/** Everything one support agent works with: the list of conversations and the open one. */
export class InboxSession {
  state: ConnectionState = 'connecting';
  readonly list = new ConversationList();
  openThread: Thread | null = null;
  private readonly tokens: TokenSource;
  private readonly api: ChatApi;
  private readonly connection: Connection;
  private readonly refresher: Syncer;
  private readonly threads = new Map<string, Thread>();
  /** Conversations being loaded by themselves. `true`: something changed meanwhile, load it again. */
  private readonly fetching = new Map<string, boolean>();
  private isLoadingMore = false;
  private isWatching = false;

  constructor(private readonly options: Options) {
    const { serverUrl, getToken, onUserChanged, onChange } = options;
    this.tokens = new TokenSource({ getToken, onUserChanged, isFor: 'staff' });
    this.api = new ChatApi(serverUrl, this.tokens);
    this.connection = new Connection({ serverUrl, tokens: this.tokens, onState: (state) => this.setState(state) });
    this.refresher = new Syncer({ work: () => this.loadList(), onDone: onChange, isOnline: () => this.connection.isOnline });
    this.listen();
  }

  get myId(): string | null {
    return this.tokens.userId;
  }

  get hasUnsent(): boolean {
    return [...this.threads.values()].some((thread) => thread.hasUnsent);
  }

  connect(): void {
    void this.connection.connect();
  }

  stop(): void {
    this.refresher.stop();
    this.threads.forEach((thread) => thread.stop());
    this.connection.stop();
  }

  open(id: string): void {
    if (this.openThread?.id === id) return;
    const conversation = this.list.get(id);
    const thread = this.threads.get(id) ?? (conversation && this.addThread(conversation));
    if (!thread) return;
    this.openThread?.close();
    this.openThread = thread;
    thread.open();
    this.options.onChange();
  }

  close(): void {
    this.openThread?.close();
    this.openThread = null;
    this.options.onChange();
  }

  /** Whether the agent can see the inbox, or has another browser tab in front. */
  setWatching(isWatching: boolean): void {
    this.isWatching = isWatching;
    if (!isWatching) return;
    this.connect();
    void this.markRead();
  }

  async loadMore(filter: Filter): Promise<void> {
    const cursor = this.list.cursor(filter);
    if (!cursor || this.isLoadingMore) return;
    this.isLoadingMore = true;
    try {
      const page = await this.api.inbox(filter, cursor);
      // After reconnecting the list starts over, and this page would leave a gap.
      if (this.list.cursor(filter) === cursor) this.list.append(filter, page);
    } catch {
      // The button stays, so the person can try again.
    }
    this.isLoadingMore = false;
    this.options.onChange();
  }

  private addThread(conversation: Conversation): Thread {
    const { api, connection, options } = this;
    const thread = new Thread({
      conversation,
      api,
      connection,
      me: () => this.myId,
      state: () => this.state,
      onChange: options.onChange,
      onLoaded: (item) => this.list.put(item),
      onJoined: (joined) => this.list.update(joined),
      onSent: (message) => this.list.receive(message, { isMine: true, isUnread: false }),
      onReady: () => void this.markRead(),
    });
    this.threads.set(conversation.id, thread);
    return thread;
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    if (state === 'online') {
      void this.refresher.run();
      this.threads.forEach((thread) => thread.connected());
    } else this.threads.forEach((thread) => thread.disconnected());
    this.options.onChange();
  }

  private async loadList(): Promise<void> {
    this.list.beginLoading();
    const [waiting, mine, all] = await Promise.all(FILTERS.map((filter) => this.api.inbox(filter)));
    this.list.replace({ waiting, mine, all });
  }

  /** A conversation that is not in the list yet, for example an old one that woke up. */
  private async fetchOne(id: string): Promise<void> {
    if (this.fetching.has(id)) return void this.fetching.set(id, true);
    do {
      this.fetching.set(id, false);
      const item = await this.api.conversation(id).catch(() => null); // reconnecting loads the list again
      if (item) this.list.put(item);
    } while (this.fetching.get(id));
    this.fetching.delete(id);
    this.options.onChange();
  }

  private listen(): void {
    const { connection, threads } = this;
    connection.on('new-message', (message) => this.receive(message));
    connection.on('message-delivered', ({ conversationId, messageId, deliveredAt }) => threads.get(conversationId)?.history.tick(messageId, { deliveredAt }));
    connection.on('message-read', ({ conversationId, messageId, readAt }) => threads.get(conversationId)?.history.tick(messageId, { readAt }));
    connection.on('conversation-read', ({ conversationId, readBy, readAt }) => {
      if (readBy === this.myId) this.list.markRead(conversationId); // read in another tab
      else if (this.myId) threads.get(conversationId)?.history.tickAllRead(this.myId, readAt);
    });
    connection.on('conversation-created', (conversation) => this.list.put({ ...conversation, lastMessage: null, unreadCount: 0 }));
    connection.on('participant-joined', ({ conversation }) => this.joined(conversation));
    connection.on('user-typing', ({ conversationId, userId, isTyping }) => {
      if (userId !== this.myId) threads.get(conversationId)?.setTyping(isTyping);
    });
    connection.on('user-presence', (person) => this.openThread?.setPresence(person));
    for (const event of EVENTS) connection.on(event, this.options.onChange);
  }

  private joined(conversation: Conversation): void {
    this.threads.get(conversation.id)?.update(conversation);
    if (this.list.has(conversation.id)) this.list.update(conversation);
    else void this.fetchOne(conversation.id);
  }

  private receive(message: Message): void {
    const { conversationId, senderId, id: messageId } = message;
    const thread = this.threads.get(conversationId);
    const isMine = senderId === this.myId;
    const known = this.list.get(conversationId);
    const isJoined = thread?.isJoined ?? (known !== undefined && takesPart(known, this.myId));
    const isSeen = this.isWatching && thread !== undefined && thread === this.openThread && thread.isLoaded && isJoined;
    thread?.receive(message);
    if (known) this.list.receive(message, { isMine, isUnread: !isSeen });
    else void this.fetchOne(conversationId);
    // The server ignores this from agents who only look, so the customer's ticks stay honest.
    if (!isMine && isJoined) this.connection.notify(isSeen ? 'message-read' : 'message-ack', { messageId });
    const isWithColleague = known !== undefined && !isWaiting(known) && !isJoined;
    if (message.senderRole === 'member' && !isWithColleague) this.options.onIncoming(message);
  }

  private async markRead(): Promise<void> {
    const thread = this.openThread;
    this.options.onChange();
    if (!this.isWatching || !thread?.isLoaded || !thread.isJoined) return;
    if (this.list.get(thread.id)?.unreadCount === 0) return;
    this.list.markRead(thread.id);
    await this.api.markRead(thread.id).catch(() => undefined); // counted again on reconnect
  }
}
