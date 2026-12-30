import { Inbox } from './inbox';
import { inboxOptionsFromScript } from './inboxSettings';

declare global {
  interface Window {
    InAppChatInbox?: Inbox;
  }
}

function begin(inbox: Inbox, script: HTMLScriptElement | null): void {
  const options = script && inboxOptionsFromScript(script);
  if (options) inbox.start(options);
}

/** `currentScript` is known only while the script itself runs, so it is read first. */
function main(): void {
  const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : null;
  if (window.InAppChatInbox) return console.warn('[in-app-chat] The inbox script is on this page twice');
  const inbox = new Inbox(script);
  window.InAppChatInbox = inbox;
  // Later, because the place for the inbox may come after the script.
  if (document.readyState !== 'loading') begin(inbox, script);
  else document.addEventListener('DOMContentLoaded', () => begin(inbox, script), { once: true });
}

main();
