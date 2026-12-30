import type { z } from 'zod';
import type { RateRuleName } from '../live/rateLimiter';
import type { ChatSocket } from '../live/siteChannel';
import type { SiteContext } from '../services/siteContext';
import { toWireError, type WireError } from '../utils/chatError';
import { parseInput } from '../utils/parseInput';

export type Connection = { socket: ChatSocket; ctx: SiteContext };

type EventSpec<S extends z.ZodType> = { name: string; rule: RateRuleName; schema: S };
type Ack = (reply: { data: unknown } | { error: WireError }) => void;

/**
 * The only way to listen to a client event. Before a handler runs, the rate limit is checked and
 * the payload validated, and whatever it throws becomes an error reply.
 *
 * This matters most for handlers with nothing to wait for: Socket.IO does not catch what they
 * throw, so in the chat this was built from, one malformed payload stopped the whole process.
 */
export function onEvent<S extends z.ZodType>(
  { socket, ctx }: Connection,
  spec: EventSpec<S>,
  handle: (payload: z.output<S>) => unknown,
): void {
  socket.on(spec.name, async (payload: unknown, callback: unknown) => {
    // The client decides what the last argument is. It is a function only if they want a reply.
    const reply: Ack = typeof callback === 'function' ? (callback as Ack) : () => undefined;
    try {
      ctx.limit(spec.rule);
      const data = await handle(parseInput(spec.schema, payload));
      reply({ data: data ?? null });
    } catch (err) {
      const error = toWireError(err);
      if (error.code === 'SERVER_ERROR') console.error(`[ws] ${spec.name}`, err);
      reply({ error });
    }
  });
}
