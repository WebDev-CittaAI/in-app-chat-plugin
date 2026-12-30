import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express, Request } from 'express';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * Gives a request of the website to the chat's own Express, whatever version the website uses. In
 * Express 5 `query` belongs to the kind of request and not to the request itself, so it would be
 * lost here. Kept on the request, it survives.
 */
export const handOver = (chat: Express): Handler => (req, res) => {
  const { query } = req as Request;
  if (query) Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true, enumerable: true });
  chat(req as Request, res as Parameters<Express>[1]);
};
