import { randomBytes } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { startChatServer, type RunningChatServer } from '../../src/chatServer';
import { createSite, type Site } from '../../src/data/siteRepository';
import { devRoutes } from '../../src/http/devRoutes';
import { createDevTokens, type DevUser } from '../../src/identity/devTokens';
import { anyOf } from '../../src/identity/identity';
import { createSecretBox } from '../../src/identity/secretBox';
import { createSiteTokens } from '../../src/identity/siteTokens';
import type { WireError } from '../../src/utils/chatError';
import { closeTestDatabase, openTestDatabase } from './testDatabase';

export type Reply = { data?: any; error?: WireError };
export type HttpReply = { status: number; headers: Headers; body: any };

const WAIT_MS = 3000;

/** A real person with a real connection: everything goes over HTTP and WebSocket. */
export class TestUser {
  /** Every live event received, in order. */
  readonly events: { name: string; data: any }[] = [];

  constructor(
    readonly user: DevUser,
    readonly token: string,
    readonly socket: Socket,
    private readonly url: string,
  ) {
    socket.onAny((name: string, data: unknown) => this.events.push({ name, data }));
  }

  emit(event: string, payload?: unknown): Promise<Reply> {
    return this.socket.timeout(WAIT_MS).emitWithAck(event, payload);
  }

  received(name: string): any[] {
    return this.events.filter((e) => e.name === name).map((e) => e.data);
  }

  /** Waits for an event of this name that matches, including one that already arrived. */
  async waitFor(name: string, matches: (data: any) => boolean = () => true): Promise<any> {
    const deadline = Date.now() + WAIT_MS;
    while (Date.now() < deadline) {
      const found = this.received(name).find(matches);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    throw new Error(`${this.user.site}/${this.user.userId} never received ${name}`);
  }

  http(method: string, path: string, body?: unknown): Promise<HttpReply> {
    return callHttp(this.url + path, { method, token: this.token, body });
  }

  async reconnect(): Promise<void> {
    this.socket.connect();
    await connected(this.socket);
  }
}

type HttpCall = { method: string; token?: string; body?: unknown; origin?: string };

export async function callHttp(url: string, { method, token, body, origin }: HttpCall): Promise<HttpReply> {
  const response = await fetch(url, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(origin ? { Origin: origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

export function connected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
}

/** The real server on a free port, with two sites and a throwaway database. */
export class ChatHarness {
  readonly tokens = createDevTokens(randomBytes(32).toString('hex'));
  readonly box = createSecretBox(randomBytes(32));
  readonly sites = {} as Record<'a' | 'b', Site>;
  private server!: RunningChatServer;
  private readonly users: TestUser[] = [];

  get url(): string {
    return this.server.url.replace('localhost', '127.0.0.1');
  }

  async start(): Promise<void> {
    await openTestDatabase();
    this.sites.a = await createSite({ slug: 'site-a', name: 'Site A', allowedOrigins: ['https://a.test'] });
    this.sites.b = await createSite({ slug: 'site-b', name: 'Site B', allowedOrigins: ['https://b.test'] });
    this.server = await startChatServer({
      config: { port: 0, host: '127.0.0.1', allowLocalOrigins: true, isProduction: false },
      verifier: anyOf([createSiteTokens(this.box), this.tokens]),
      recheckEveryMs: 50,
      addRoutes: (app) => void app.use('/dev', devRoutes(this.tokens)),
    });
  }

  async stop(): Promise<void> {
    this.disconnectAll();
    await this.server.close();
    await closeTestDatabase();
  }

  disconnectAll(): void {
    for (const { socket } of this.users.splice(0)) socket.disconnect();
  }

  open(token: unknown, options: { origin?: string; transport?: 'websocket' | 'polling' } = {}): Socket {
    const { origin, transport = 'websocket' } = options;
    const extraHeaders = origin ? { Origin: origin } : undefined;
    return io(this.url, { auth: { token }, transports: [transport], extraHeaders, reconnection: false, forceNew: true });
  }

  /** `connect('site-a', 'member', '42')` signs in member "42" of site A and connects them. */
  async connect(site: string, role: DevUser['role'], userId: string, tokenSeconds?: number): Promise<TestUser> {
    const user: DevUser = { site, role, userId, name: `${role} ${userId}` };
    const token = this.tokens.issue(user, tokenSeconds);
    const connection = new TestUser(user, token, this.open(token), this.url);
    this.users.push(connection);
    await connected(connection.socket);
    return connection;
  }

  async startConversation(member: TestUser, input: object = {}): Promise<string> {
    const reply = await member.http('POST', '/v1/conversations', input);
    return reply.body.data.id;
  }

  /** A member and an agent of one site, both in the same conversation with it open. */
  async pair(site: string, memberId: string, agentId: string) {
    const member = await this.connect(site, 'member', memberId);
    const agent = await this.connect(site, 'agent', agentId);
    const conversationId = await this.startConversation(member);
    await agent.http('POST', `/v1/conversations/${conversationId}/participants`);
    await member.emit('join-conversation', { conversationId });
    await agent.emit('join-conversation', { conversationId });
    return { member, agent, conversationId };
  }
}
