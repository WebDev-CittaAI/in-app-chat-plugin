import type { z } from 'zod';
import { ChatError } from './chatError';

/** The checked value, or an INVALID refusal that names the first bad field. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue.path.join('.');
  throw new ChatError('INVALID', field ? `${field}: ${issue.message}` : issue.message);
}
