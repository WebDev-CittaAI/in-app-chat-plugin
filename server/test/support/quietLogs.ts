import { beforeEach, vi } from 'vitest';

// Refusals and forced failures are logged on purpose. Tests that care look at the spy.
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
