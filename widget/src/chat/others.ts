import type { Presence } from './wire';

/** If "stopped typing" gets lost, don't show it forever. */
const TYPING_ENDS_MS = 6000;

/** What the support side is doing right now: online, typing. */
export class Others {
  isTyping = false;
  private readonly online = new Map<string, boolean>();
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly onChange: () => void) {}

  get isAnyoneOnline(): boolean {
    return [...this.online.values()].includes(true);
  }

  setPresence(people: Presence[]): void {
    for (const { userId, online } of people) this.online.set(userId, online);
    this.onChange();
  }

  setTyping(isTyping: boolean): void {
    clearTimeout(this.timer);
    this.isTyping = isTyping;
    if (isTyping) this.timer = setTimeout(() => this.setTyping(false), TYPING_ENDS_MS);
    this.onChange();
  }

  /** While offline we don't know. */
  forget(): void {
    this.online.clear();
    this.setTyping(false);
  }
}
