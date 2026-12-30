import type { Server, Socket } from 'socket.io';
import type { SiteId } from '../data/siteId';
import type { ServerEvents } from './events';

export type ChatServer = Server<Record<string, never>, ServerEvents>;
export type ChatSocket = Socket<Record<string, (...args: unknown[]) => void>, ServerEvents>;

/** Who an event is for. Someone covered twice still gets it once. */
export type Audience = {
  userIds?: string[];
  /** Everyone who has this conversation open. */
  conversationIds?: string[];
  /** All of the site's agents and admins. */
  staff?: boolean;
  /** The connection that caused the event, which must not get it back. */
  exceptSocketId?: string;
};

/**
 * One site's live events. This is the only place that builds room names or sends to a room, and
 * every name starts with the site, so an event cannot reach another site.
 */
export class SiteChannel {
  constructor(
    private readonly io: ChatServer,
    private readonly siteId: SiteId,
  ) {}

  /** The rooms a person is in for as long as they are connected. */
  async joinPersonal(socket: ChatSocket, person: { userId: string; isStaff: boolean }): Promise<void> {
    await socket.join([this.userRoom(person.userId), ...(person.isStaff ? [this.staffRoom()] : [])]);
  }

  async joinConversation(socket: ChatSocket, conversationId: string): Promise<void> {
    await socket.join(this.conversationRoom(conversationId));
  }

  async leaveConversation(socket: ChatSocket, conversationId: string): Promise<void> {
    await socket.leave(this.conversationRoom(conversationId));
  }

  send<E extends keyof ServerEvents>(to: Audience, event: E, ...args: Parameters<ServerEvents[E]>): void {
    const rooms = [
      ...(to.userIds ?? []).map((id) => this.userRoom(id)),
      ...(to.conversationIds ?? []).map((id) => this.conversationRoom(id)),
      ...(to.staff ? [this.staffRoom()] : []),
    ];
    // Socket.IO sends to EVERY connection, of every site, when it is given no rooms.
    if (rooms.length === 0) return;
    const target = this.io.to(rooms).except(to.exceptSocketId ?? []);
    target.emit(event, ...(args as Parameters<ServerEvents[E]>));
  }

  private userRoom = (userId: string) => `site:${this.siteId}:user:${userId}`;
  private conversationRoom = (id: string) => `site:${this.siteId}:conversation:${id}`;
  private staffRoom = () => `site:${this.siteId}:staff`;
}
