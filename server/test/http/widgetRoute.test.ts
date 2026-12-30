import { expect, it, vi } from 'vitest';
import { serveWidget } from '../../src/http/widgetRoute';

/** What happens to the request when sending the file ends with `err`. */
function serve(err?: Error, headersSent = false) {
  const next = vi.fn();
  const sendFile = vi.fn((_path: string, _options: object, done: (err?: Error) => void) => done(err));
  serveWidget({} as never, { sendFile, headersSent } as never, next);
  return { next, file: sendFile.mock.calls[0][0] };
}

it('sends the built widget', () => {
  const { next, file } = serve();
  expect(file).toMatch(/\/widget\/dist\/widget\.js$/);
  expect(next).not.toHaveBeenCalled();
});

it('answers "not found" when it was not built, unless the visitor left half way', () => {
  expect(serve(new Error('ENOENT')).next).toHaveBeenCalledWith(expect.objectContaining({ code: 'NOT_FOUND' }));
  expect(serve(new Error('aborted'), true).next).not.toHaveBeenCalled();
});
