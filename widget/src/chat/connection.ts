import { io, type Socket } from 'socket.io-client';
import { ChatProblem, canWorkLater, toProblem } from './problem';
import type { TokenSource } from './tokens';
import type { ServerEvents } from './wire';

/** `stopped` means that trying again by itself would not help. */
export type ConnectionState = 'connecting' | 'online' | 'offline' | 'signed-out' | 'stopped';

type Options = {
  serverUrl: string;
  tokens: TokenSource;
  onState: (state: ConnectionState) => void;
};

const ANSWER_WITHIN_MS = 10_000;
const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;
/** A refused token is usually a setup mistake. Don't keep asking the website for new ones. */
const LONGEST_WAIT_REFUSED_MS = 5 * 60_000;
const RENEW_RETRY_MS = 10_000;

/**
 * The live half of the chat server. It reconnects by itself, always with a token that still
 * works. Socket.IO's own reconnecting is off, because it knows nothing about tokens.
 */
export class Connection {
  private readonly socket: Socket;
  private token = '';
  private failures = 0;
  private isAttempting = false;
  private isStopped = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private renewTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: Options) {
    const { origin, pathname } = new URL(options.serverUrl);
    this.socket = io(origin, {
      path: `${pathname.replace(/\/$/, '')}/socket.io`,
      auth: (send) => send({ token: this.token }),
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      transports: ['websocket', 'polling'],
      tryAllTransports: true, // some company networks block WebSocket
    });
    this.socket.on('connect', () => this.connected());
    this.socket.on('connect_error', (err) => this.failed(toProblem((err as { data?: unknown }).data)));
    this.socket.on('disconnect', () => this.disconnected());
    this.socket.on('auth-expired', () => options.tokens.forget(this.token));
  }

  get isOnline(): boolean {
    return this.socket.connected;
  }

  on<E extends keyof ServerEvents>(event: E, listener: ServerEvents[E]): void {
    this.socket.on(event as string, listener);
  }

  /** Connects now. Also ends a wait, for example when the network is back. */
  async connect(): Promise<void> {
    if (this.isStopped || this.isAttempting || this.isOnline) return;
    this.isAttempting = true;
    clearTimeout(this.retryTimer);
    this.options.onState('connecting');
    try {
      this.token = await this.options.tokens.get();
      if (!this.isStopped) this.socket.connect();
    } catch (err) {
      this.failed(toProblem(err));
    }
  }

  stop(): void {
    this.isStopped = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.renewTimer);
    this.socket.off();
    this.socket.disconnect();
  }

  /** Sends an event and waits for the server's answer. */
  async request<T>(event: string, payload: object): Promise<T> {
    // Without this, Socket.IO would keep the event and send it at a moment we don't choose.
    if (!this.isOnline) throw new ChatProblem('OFFLINE', 'Not connected');
    let reply: { data: T } | { error: unknown };
    try {
      reply = await this.socket.timeout(ANSWER_WITHIN_MS).emitWithAck(event, payload);
    } catch (err) {
      throw toProblem(err);
    }
    if ('error' in reply) throw toProblem(reply.error);
    return reply.data;
  }

  /** Sends an event that may get lost, such as typing. */
  notify(event: string, payload: object): void {
    if (this.isOnline) this.socket.emit(event, payload);
  }

  private connected(): void {
    this.isAttempting = false;
    this.failures = 0;
    this.planRenewal(this.options.tokens.msUntilRenewal);
    this.options.onState('online');
  }

  private disconnected(): void {
    clearTimeout(this.renewTimer);
    this.options.onState('offline');
    this.retryIn(FIRST_WAIT_MS);
  }

  private failed(problem: ChatProblem): void {
    this.isAttempting = false;
    if (this.isStopped || problem.code === 'USER_CHANGED') return;
    if (problem.code === 'SIGNED_OUT') return this.options.onState('signed-out');
    if (!canWorkLater(problem)) {
      console.error(`[in-app-chat] ${problem.message}`);
      return this.options.onState('stopped');
    }
    const isRefused = problem.code === 'UNAUTHORIZED';
    if (isRefused) {
      this.options.tokens.forget(this.token);
      if (this.failures === 1) console.warn('[in-app-chat] The chat server refuses the token of this website');
    }
    const longest = isRefused ? LONGEST_WAIT_REFUSED_MS : LONGEST_WAIT_MS;
    const wait = Math.min(FIRST_WAIT_MS * 2 ** this.failures, longest);
    this.failures += 1;
    this.options.onState('offline');
    this.retryIn(Math.max(wait, problem.retryAfterMs));
  }

  /** Spread out, so that not everyone comes back at the same moment after a server restart. */
  private retryIn(ms: number): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), ms * (1 + Math.random()));
  }

  private planRenewal(ms: number): void {
    clearTimeout(this.renewTimer);
    this.renewTimer = setTimeout(() => void this.renew(), ms);
  }

  /** Keeps this connection past the end of its first token. If it fails, we reconnect later. */
  private async renew(): Promise<void> {
    try {
      const token = await this.options.tokens.renew();
      await this.request('refresh-token', { token });
      this.token = token;
      if (this.isOnline) this.planRenewal(this.options.tokens.msUntilRenewal);
    } catch {
      if (this.isOnline && !this.isStopped) this.planRenewal(RENEW_RETRY_MS);
    }
  }
}
