import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { signChatToken, type SiteKey, type WebsiteUser } from '../../demo/websiteBackend';

const listen = (server: net.Server): Promise<number> =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

/** Styles a careless or hostile website might have. None of it may reach the widget. */
const LOUD_STYLES = `
  * { font-size: 40px !important; color: red !important; letter-spacing: 9px; direction: rtl; }
  in-app-chat, in-app-chat-inbox, div, button, ol, li { display: none !important; position: static !important; opacity: 0.1 !important; }`;

/**
 * A client website of its own: another address than the chat server, its own sign-in, and strict
 * security rules (CSP) that allow only what STANDALONE.md asks for.
 */
export class Website {
  /** Who is signed in here. Null for nobody. */
  user: WebsiteUser | null = null;
  /** Who is signed in on the page for support staff. */
  agent: WebsiteUser | null = null;
  tokensGiven = 0;
  /** Extra attributes for the script tag. */
  attributes = '';
  sign = signChatToken;
  private port = 0;
  private readonly server = http.createServer((req, res) => {
    if (req.method === 'POST') return this.answerToken(res, req.url === '/agent-chat-token' ? this.agent : this.user);
    const { host } = new URL(this.chatUrl);
    const rules = `default-src 'none'; style-src 'nonce-page'; script-src ${this.chatUrl}; connect-src 'self' ${this.chatUrl} ws://${host}`;
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': rules });
    res.end(`<!doctype html><title>Shop</title><meta name="viewport" content="width=device-width">
      <style nonce="page">${LOUD_STYLES}</style><h1>Shop</h1><input id="search">
      ${req.url === '/staff' ? this.inboxTag : this.widgetTag}<footer>End</footer>`);
  });

  constructor(
    private readonly chatUrl: string,
    public key: SiteKey,
  ) {}

  private get widgetTag(): string {
    return `<script src="${this.chatUrl}/widget.js" data-token-url="/chat-token" ${this.attributes} async></script>`;
  }

  private get inboxTag(): string {
    return `<script src="${this.chatUrl}/inbox.js" data-token-url="/agent-chat-token" data-height="500px"></script>`;
  }

  get url(): string {
    return `http://localhost:${this.port}`;
  }

  async start(): Promise<this> {
    this.port = await listen(this.server);
    return this;
  }

  stop(): void {
    this.server.close();
    this.server.closeAllConnections();
  }

  private answerToken(res: http.ServerResponse, user: WebsiteUser | null): void {
    if (!user) return void res.writeHead(401).end();
    this.tokensGiven += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ token: this.sign(user, this.key) }));
  }
}

/** The network between browsers and the chat server, which tests can cut. */
export class Network {
  private isCut = false;
  private readonly open = new Set<net.Socket>();
  private readonly server = net.createServer((client) => {
    if (this.isCut) return void client.destroy();
    const target = net.connect(this.targetPort, '127.0.0.1');
    for (const [from, to] of [[client, target], [target, client]]) {
      this.open.add(from);
      from.pipe(to);
      from.on('error', () => to.destroy());
      from.on('close', () => (this.open.delete(from), to.destroy()));
    }
  });

  constructor(private readonly targetPort: number) {}

  /** The address browsers use for the chat server. */
  async start(): Promise<string> {
    return `http://localhost:${await listen(this.server)}`;
  }

  cut(): void {
    this.isCut = true;
    this.open.forEach((socket) => socket.destroy());
  }

  restore(): void {
    this.isCut = false;
  }

  stop(): void {
    this.cut();
    this.server.close();
  }
}
