import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { jsonErrorHandler } from '../../src/http/errorHandler';
import { ChatError } from '../../src/utils/chatError';

function handle(err: unknown, headersSent = false) {
  const res = { headersSent, setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  jsonErrorHandler(err, { method: 'GET', path: '/x' } as Request, res as unknown as Response, next);
  return { res, next };
}

describe('jsonErrorHandler', () => {
  it('hides the details of an unexpected error and logs it', () => {
    const { res } = handle(new Error('secret internal detail'));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('secret');
    expect(console.error).toHaveBeenCalled();
  });

  it('gives Retry-After in whole seconds', () => {
    const { res } = handle(new ChatError('RATE_LIMITED', 'slow', 1200));
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '2');
  });

  it('leaves a reply that already started to Express', () => {
    const err = new Error('late');
    const { res, next } = handle(err, true);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.json).not.toHaveBeenCalled();
  });
});
