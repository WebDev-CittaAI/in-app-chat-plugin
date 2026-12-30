/**
 * The widget lives in a shadow root, so the website's styles don't reach it and these don't reach
 * the website. Only the outer element can be styled from outside: that is why `:host` uses
 * `!important`. Sizes are in px because `rem` depends on the website.
 */
export const STYLES = `
:host { all: initial !important; direction: ltr !important; position: fixed !important; inset: auto !important; z-index: 2147483000 !important; }
:host([hidden]) { display: none !important; }
*, *::before, *::after { box-sizing: border-box; margin: 0; }
[hidden] { display: none !important; }
.root {
  --ink: #2a2f3a; --muted: #5f667a; --line: #dde6f3; --paper: #f2f6fd; --danger: #b42318;
  font: 14px/1.45 "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--ink); -webkit-font-smoothing: antialiased; text-align: start;
}
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.launcher {
  position: fixed; bottom: calc(20px + env(safe-area-inset-bottom)); right: 20px;
  display: grid; place-items: center; width: 58px; height: 58px; border-radius: 50%;
  background: var(--accent); color: var(--on-accent); box-shadow: 0 16px 34px -14px rgba(4, 22, 47, .6), 0 2px 8px rgba(4, 22, 47, .18);
  transition: transform .18s cubic-bezier(.22, .61, .36, 1);
}
.launcher:hover { transform: translateY(-2px); }
.launcher:active { transform: scale(.96); }
.launcher:focus-visible { outline-offset: 3px; }
.badge {
  position: absolute; top: -3px; right: -3px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
  background: #d92d20; color: #fff; border: 2px solid #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center;
}

.panel {
  position: fixed; right: 20px; bottom: calc(92px + env(safe-area-inset-bottom)); display: flex; flex-direction: column;
  width: 380px; max-width: calc(100vw - 40px); height: min(620px, calc(100dvh - 116px)); overflow: hidden;
  background: #f8fafe; border: 1px solid var(--line); border-radius: 20px; box-shadow: 0 30px 60px -24px rgba(23, 26, 33, .38);
  animation: rise .24s cubic-bezier(.22, .61, .36, 1);
}
.left .launcher, .left .panel { right: auto; left: 20px; }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } }

.header { display: flex; align-items: center; gap: 12px; padding: 14px 14px 14px 18px; background: #fff; border-bottom: 1px solid var(--line); }
.names { flex: 1; min-width: 0; }
.title { font-size: 15px; font-weight: 700; color: #171a21; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.status { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted); }
.status::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #aab2c5; }
.status.online::before { background: #0a8f6d; }
.close { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--muted); }
.close:hover { background: var(--paper); color: var(--ink); }

.scroll { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 14px 16px; }
.scroll:focus-visible { outline-offset: -3px; }
.greeting { display: grid; justify-items: center; gap: 12px; padding: 56px 24px 24px; text-align: center; color: var(--muted); overflow-wrap: anywhere; }
.greeting span { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: var(--accent); color: var(--on-accent); }
.note { padding: 24px; text-align: center; color: var(--muted); }
.older { display: block; margin: 0 auto 6px; padding: 8px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; background: #fff; border: 1px solid var(--line); }
.list { list-style: none; padding: 0; }
.row { position: relative; display: flex; flex-direction: column; align-items: flex-start; margin-top: 3px; }
.row.first { margin-top: 12px; }
.row.mine { align-items: flex-end; }
.day { display: flex; align-items: center; gap: 10px; width: 100%; margin: 6px 0 12px; font-size: 11.5px; font-weight: 600; color: var(--muted); }
.day::before, .day::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.sender { margin: 0 0 3px 4px; font-size: 12px; font-weight: 600; color: var(--muted); overflow-wrap: anywhere; }
.bubble {
  max-width: 82%; padding: 9px 13px; border-radius: 16px 16px 16px 5px; background: #fff; border: 1px solid var(--line);
  white-space: pre-wrap; overflow-wrap: anywhere; unicode-bidi: plaintext; user-select: text; -webkit-user-select: text;
}
.mine .bubble { border-radius: 16px 16px 5px 16px; background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.meta { display: flex; justify-content: flex-end; align-items: center; gap: 4px; margin-top: 2px; font-size: 11px; color: var(--muted); }
.mine .meta { color: var(--on-accent); }
.meta.read .tick { color: var(--tick-read); }
.tick { display: grid; }
.failed { display: flex; gap: 12px; margin-top: 4px; font-size: 12.5px; color: var(--danger); }
.failed button { padding: 2px 0; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
.typing { height: 22px; padding: 0 20px; font-size: 12.5px; color: var(--muted); }

.composer { display: flex; align-items: flex-end; gap: 8px; margin: 0 14px 14px; padding: 6px 6px 6px 16px; background: #fff; border: 1px solid #8a94a8; border-radius: 24px; }
.composer:focus-within { border-color: var(--focus); box-shadow: 0 0 0 1px var(--focus); }
.composer textarea {
  flex: 1; min-width: 0; height: 36px; max-height: 120px; padding: 8px 0; border: 0; outline: 0; resize: none;
  background: transparent; color: #171a21; font: inherit; line-height: 20px; overflow-y: auto;
}
.composer textarea::placeholder { color: var(--muted); opacity: 1; }
.send { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 50%; background: var(--accent); color: var(--on-accent); }
.send[aria-disabled="true"] { background: #e9eff9; color: #7d869a; cursor: default; }

@media (max-width: 480px), (max-height: 420px) {
  .root .panel {
    inset: var(--view-top, 0) 0 auto; width: 100%; max-width: none; height: var(--view-height, 100dvh);
    border: 0; border-radius: 0; padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
  }
  .root.open .launcher { display: none; }
  .composer textarea { font-size: 16px; } /* smaller, and iPhones zoom the page when typing */
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
@media (forced-colors: active) { .launcher, .send, .mine .bubble { border: 1px solid; } }
@media print { .root { display: none; } }
`;

/** Constructed style sheets also work on websites whose security rules forbid inline styles. */
export function addStyles(root: ShadowRoot): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLES);
  root.adoptedStyleSheets = [sheet];
}
