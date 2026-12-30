import { InboxSession } from './inboxSession';
import { readInboxSettings, type InboxOptions } from './inboxSettings';
import { InboxView } from './inboxView';

type Running = { session: InboxSession; view: InboxView };

/** What websites use as `window.InAppChatInbox`. */
export class Inbox {
  private running: Running | null = null;

  constructor(private readonly script: HTMLScriptElement | null) {}

  /** Shows the inbox for the agent who is signed in on the website. Starting again starts from empty. */
  start(options: InboxOptions): void {
    this.stop();
    const settings = readInboxSettings(options, this.script);
    const session: InboxSession = new InboxSession({
      ...settings,
      onChange: () => view.update(),
      onIncoming: (message) => view.announce(message),
      // Somebody else signed in: nothing of the previous person may stay on screen.
      onUserChanged: () => this.start(options),
    });
    const view = new InboxView(settings, session);
    this.running = { session, view };
    session.connect();
    view.watch();
  }

  /** Call this when the agent signs out. It removes the inbox and everything it holds. */
  stop(): void {
    this.running?.session.stop();
    this.running?.view.remove();
    this.running = null;
  }
}
