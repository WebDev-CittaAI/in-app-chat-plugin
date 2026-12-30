const DUPLICATE_KEY = 11000;

/** True when a unique index refused the write: someone stored the same key first. */
export function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === DUPLICATE_KEY;
}
