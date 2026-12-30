type ServerCode =
  | 'INVALID'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR';

/**
 * `OFFLINE`: no answer, so trying again may work. `SIGNED_OUT`: the website says nobody is signed
 * in. `BAD_SETUP`: the website gave us something that is not a chat token, or one with the wrong role.
 * `USER_CHANGED`: somebody else is signed in now.
 */
export type ProblemCode = ServerCode | 'OFFLINE' | 'SIGNED_OUT' | 'BAD_SETUP' | 'USER_CHANGED';

export class ChatProblem extends Error {
  constructor(
    readonly code: ProblemCode,
    message: string,
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}

const CAN_WORK_LATER: ProblemCode[] = ['OFFLINE', 'RATE_LIMITED', 'SERVER_ERROR', 'UNAUTHORIZED'];

export const canWorkLater = (problem: ChatProblem): boolean => CAN_WORK_LATER.includes(problem.code);

type WireError = { code: ServerCode; message: string; retryAfterMs?: number };

const isWireError = (value: unknown): value is WireError =>
  typeof value === 'object' && value !== null && 'code' in value && 'message' in value;

/** The server's own error if there is one. Anything else means we got no proper answer. */
export function toProblem(value: unknown): ChatProblem {
  if (value instanceof ChatProblem) return value;
  if (isWireError(value)) return new ChatProblem(value.code, value.message, value.retryAfterMs);
  return new ChatProblem('OFFLINE', value instanceof Error ? value.message : 'No answer');
}
