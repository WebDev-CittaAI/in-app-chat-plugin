import { folderOf, optionsFromScript } from './settings';
import { Widget } from './widget';

declare global {
  interface Window {
    InAppChat?: Widget;
  }
}

function begin(widget: Widget, script: HTMLScriptElement | null): void {
  const options = script && optionsFromScript(script);
  if (options) widget.start(options);
}

/** `currentScript` is known only while the script itself runs, so it is read first. */
function main(): void {
  const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : null;
  if (window.InAppChat) return console.warn('[in-app-chat] The script is on this page twice');
  const widget = new Widget(script?.src ? folderOf(script.src) : null);
  window.InAppChat = widget;
  if (document.body) begin(widget, script);
  else document.addEventListener('DOMContentLoaded', () => begin(widget, script), { once: true });
}

main();
