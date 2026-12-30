import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express, type RequestHandler } from 'express';
import { addChat, type AddChatOptions, type Chat, type WebsiteUser } from '../../src/addChat';

const READY_WITHIN_MS = 5000;
/** Websites differ in their Express version and in how they read bodies. */
type Setup = { framework?: () => Express; bodyParser?: RequestHandler | null };

/** A website's own backend with a login (a cookie with the person's name) and the chat inside. */
export class HostWebsite {
  readonly people: Record<string, WebsiteUser> = {};
  readonly app: Express;
  readonly server: http.Server;
  chat!: Chat;

  constructor(private readonly options: Pick<AddChatOptions, 'mongoUrl'> & Partial<AddChatOptions>, setup: Setup = {}) {
    this.app = (setup.framework ?? express)();
    this.server = http.createServer(this.app);
    if (setup.bodyParser !== null) this.app.use(setup.bodyParser ?? express.json());
    this.app.use((req, _res, next) => {
      const name = /who=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
      Object.assign(req, { user: name && this.people[name] });
      next();
    });
    this.app.get('/own', (_req, res) => void res.send('own page'));
  }

  get url(): string {
    return `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }

  async start(port = 0): Promise<this> {
    await new Promise<void>((resolve) => this.server.listen(port, resolve));
    this.chat = addChat({ app: this.app, server: this.server, getUser: (req) => req.user, ...this.options });
    this.app.use((_req, res) => void res.status(404).send('own not-found page'));
    return this;
  }

  /** Until the database is connected, everything that needs it says "try again". */
  async ready(): Promise<this> {
    this.people.starter ??= { id: 'starter' };
    const deadline = Date.now() + READY_WITHIN_MS;
    while (Date.now() < deadline) {
      if ((await this.as('starter', 'GET', '/chat/v1/conversations')).status === 200) return this;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('The chat did not start');
  }

  async stop(): Promise<void> {
    await this.chat.close();
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  askToken(who: string | null, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(`${this.url}/chat/token`, { method: 'POST', headers: { ...(who && { Cookie: `who=${who}` }), ...headers } });
  }

  async token(who: string): Promise<string> {
    return ((await (await this.askToken(who)).json()) as { token: string }).token;
  }

  async as(who: string, method: string, path: string, body?: object): Promise<{ status: number; body: any }> {
    const headers = { Authorization: `Bearer ${await this.token(who)}`, ...(body && { 'Content-Type': 'application/json' }) };
    const response = await fetch(this.url + path, { method, headers, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  }
}
