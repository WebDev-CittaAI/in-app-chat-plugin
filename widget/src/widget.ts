import { ChatSession } from './chat/chatSession';
import { readSettings, type ChatOptions } from './settings';
import { ChatView } from './view/chatView';

type Running = { session: ChatSession; view: ChatView };

/** What websites use as `window.InAppChat`. */
export class Widget {
  private running: Running | null = null;

  constructor(private readonly scriptFolder: string | null) {}

  /** Shows the chat for whoever is signed in on the website. Starting again starts from empty. */
  start(options: ChatOptions): void {
    this.stop();
    const settings = readSettings(options, this.scriptFolder);
    const session: ChatSession = new ChatSession({
      ...settings,
      onChange: () => view.update(),
      onIncoming: (message) => view.announce(message),
      // Somebody else signed in: nothing of the previous person may stay on screen.
      onUserChanged: () => this.start(options),
    });
    const view = new ChatView(settings, session);
    this.running = { session, view };
    session.connect();
  }

  /** Call this when the person signs out. It removes the chat and everything it holds. */
  stop(): void {
    this.running?.session.stop();
    this.running?.view.remove();
    this.running = null;
  }

  open(): void {
    this.running?.view.setOpen(true);
  }

  close(): void {
    this.running?.view.setOpen(false);
  }
}
