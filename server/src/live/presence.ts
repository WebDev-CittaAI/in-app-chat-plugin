import { personKey, type Person } from './personKey';

/** How many "last seen" times to remember. The oldest are forgotten first. */
const MAX_LAST_SEEN = 100_000;

export type PresenceState = { online: boolean; lastSeenAt: string | null };

/**
 * Who is online, in this process's memory. Running several servers needs a shared store (Redis)
 * behind these same methods.
 */
export class PresenceTracker {
  private readonly socketsByPerson = new Map<string, Set<string>>();
  private readonly lastSeen = new Map<string, Date>();

  constructor(private readonly maxLastSeen = MAX_LAST_SEEN) {}

  /** True when this is the person's first open connection. */
  connect(person: Person, socketId: string): boolean {
    const key = personKey(person);
    const sockets = this.socketsByPerson.get(key) ?? new Set<string>();
    this.socketsByPerson.set(key, sockets.add(socketId));
    return sockets.size === 1;
  }

  /** True when that was the person's last open connection. */
  disconnect(person: Person, socketId: string): boolean {
    const key = personKey(person);
    const sockets = this.socketsByPerson.get(key);
    if (!sockets?.delete(socketId) || sockets.size > 0) return false;
    this.socketsByPerson.delete(key);
    this.rememberLastSeen(key);
    return true;
  }

  stateOf(person: Person): PresenceState {
    const key = personKey(person);
    const online = this.socketsByPerson.has(key);
    return { online, lastSeenAt: online ? null : (this.lastSeen.get(key)?.toISOString() ?? null) };
  }

  private rememberLastSeen(key: string): void {
    this.lastSeen.delete(key); // re-adding moves it to the end, so the first entry is the oldest
    this.lastSeen.set(key, new Date());
    if (this.lastSeen.size <= this.maxLastSeen) return;
    const [oldest] = this.lastSeen.keys();
    this.lastSeen.delete(oldest);
  }
}
