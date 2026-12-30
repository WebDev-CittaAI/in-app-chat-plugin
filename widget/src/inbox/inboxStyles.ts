/**
 * Only for the inbox. The website chooses its place and height, and can't change anything inside.
 * `:host` uses `!important` because the outer element can be styled from outside.
 */
export const INBOX_STYLES = `
:host { all: initial !important; direction: ltr !important; display: block !important; height: var(--in-app-chat-height) !important; }
.root { height: 100%; min-height: 320px; display: flex; flex-direction: column; overflow: hidden; background: #fff; border: 1px solid var(--line); border-radius: 14px; }
.problem { padding: 10px 16px; background: #fff4e5; color: #6b3d00; border-bottom: 1px solid #f3d9b1; font-size: 13px; }
.closed .columns { display: none; }
.columns { flex: 1; min-height: 0; display: flex; }

.side { display: flex; flex-direction: column; width: 320px; flex: none; border-right: 1px solid var(--line); }
.tabs { display: flex; gap: 4px; padding: 12px; border-bottom: 1px solid var(--line); }
.tab { flex: 1; min-height: 36px; padding: 0 8px; border-radius: 9px; font-weight: 600; font-size: 13px; color: var(--muted); white-space: nowrap; }
.tab:hover { background: var(--paper); }
.tab[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }
.chats-scroll { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 6px; }
.chats { list-style: none; padding: 0; }
.chat {
  display: grid; grid-template-columns: 1fr auto; gap: 1px 10px; width: 100%; padding: 10px 12px; border-radius: 10px; text-align: start;
}
.chat:hover { background: var(--paper); }
.chat[aria-current] { background: #e6edf9; box-shadow: inset 3px 0 0 var(--focus); }
.chat:focus-visible { outline-offset: -2px; }
.who, .last, .with { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; unicode-bidi: plaintext; text-align: left; }
.who { font-weight: 700; color: #171a21; }
.when { font-size: 12px; color: var(--muted); text-align: end; }
.last { color: var(--ink); }
.count { justify-self: end; min-width: 20px; padding: 0 6px; border-radius: 10px; background: #d92d20; color: #fff; font-size: 11px; font-weight: 700; line-height: 20px; text-align: center; }
.with { grid-column: 1 / -1; font-size: 12px; color: var(--muted); }
.with.waiting { color: #9a4a00; font-weight: 600; }

.thread { flex: 1; min-width: 0; display: flex; flex-direction: column; background: #f8fafe; }
.nothing { justify-content: center; }
.back { display: none; margin-left: -8px; }
.offer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 16px; padding: 12px 16px; background: #fff; border-top: 1px solid var(--line); }
.join { min-height: 40px; padding: 0 18px; border-radius: 20px; background: var(--accent); color: var(--on-accent); font-weight: 600; }
.join[aria-disabled] { opacity: .6; }

.narrow .side { width: 100%; border: 0; }
.narrow .back { display: grid; }
.narrow .nothing, .narrow.has-thread .side { display: none; }
.narrow .composer textarea { font-size: 16px; } /* smaller, and iPhones zoom the page when typing */
@media (forced-colors: active) { .tab[aria-pressed="true"], .join, .count { border: 1px solid; } }
`;
