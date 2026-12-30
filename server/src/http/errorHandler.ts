import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ChatError, toWireError, type ChatErrorCode } from '../utils/chatError';

const SERVER_ERROR = 500;
const MS_PER_SECOND = 1000;

const STATUS: Record<ChatErrorCode, number> = {
  INVALID: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SERVER_ERROR,
};

/** Express's own refusals, such as a body that isn't JSON or is too large, carry a 4xx status. */
function toChatError(err: unknown): unknown {
  const status = (err as { status?: unknown } | null)?.status;
  const isClientError = typeof status === 'number' && status >= STATUS.INVALID && status < SERVER_ERROR;
  return isClientError ? new ChatError('INVALID', 'Invalid request') : err;
}

/** A ChatError was thrown on purpose, so its details are no news. Everything else is a bug. */
const isUnexpected = (err: unknown): boolean => toWireError(toChatError(err)).code === 'SERVER_ERROR' && !(err instanceof ChatError);

export const notFound: RequestHandler = (_req, _res, next) => next(new ChatError('NOT_FOUND', 'Not found'));

/** Every error ends here as JSON: no hanging request, no HTML page, no internal details. */
export const jsonErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const error = toWireError(toChatError(err));
  const status = STATUS[error.code];
  if (isUnexpected(err)) console.error(`[http] ${req.method} ${req.path}`, err);
  if (error.retryAfterMs !== undefined) {
    res.setHeader('Retry-After', String(Math.ceil(error.retryAfterMs / MS_PER_SECOND)));
  }
  res.status(status).json({ error });
};
