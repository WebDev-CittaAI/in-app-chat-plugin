import path from 'node:path';
import type { RequestHandler } from 'express';
import { ChatError } from '../utils/chatError';

/** Built by `npm run build` in the `widget` folder. The same path from `src/http` and `dist/http`. */
const WIDGET_FILE = path.join(__dirname, '../../../widget/dist/widget.js');
/** Short, so websites get a new version soon. After that the browser asks if the file changed. */
const CACHE_MS = 5 * 60 * 1000;

/** The script websites put on their pages. It is the same for everyone and holds no secrets. */
export const serveWidget: RequestHandler = (_req, res, next) => {
  res.sendFile(WIDGET_FILE, { maxAge: CACHE_MS }, (err) => {
    if (!err || res.headersSent) return;
    console.error('[http] widget.js is missing. Run "npm run build" in the widget folder');
    next(new ChatError('NOT_FOUND', 'The widget is not built'));
  });
};
