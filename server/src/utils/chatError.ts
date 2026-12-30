/**
 * Every refusal a client can receive. A client retries RATE_LIMITED and SERVER_ERROR, and gives up
 * on the rest.
 */
export type ChatErrorCode =
  | 'INVALID'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR';

/** An expected refusal with a message that is safe to show. Anything else thrown is a bug. */
export class ChatError extends Error {
  constructor(
    readonly code: ChatErrorCode,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ChatError';
  }
}

export type WireError = { code: ChatErrorCode; message: string; retryAfterMs?: number };

export function toWireError(err: unknown): WireError {
  if (!(err instanceof ChatError)) {
    return { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again' };
  }
  const { code, message, retryAfterMs } = err;
  return { code, message, ...(retryAfterMs === undefined ? {} : { retryAfterMs }) };
}
