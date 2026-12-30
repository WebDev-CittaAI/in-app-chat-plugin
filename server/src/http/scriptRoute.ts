import path from 'node:path';
import type { RequestHandler } from 'express';
import { ChatError } from '../utils/chatError';

/** Built by `npm run build` in the `widget` folder. The same path from `src/http` and `dist/http`. */
const SCRIPTS_FOLDER = path.join(__dirname, '../../../widget/dist');
/** Short, so websites get a new version soon. After that the browser asks if the file changed. */
const CACHE_MS = 5 * 60 * 1000;

/** The scripts websites put on their pages. They are the same for everyone and hold no secrets. */
export const serveScript = (name: 'widget.js' | 'inbox.js'): RequestHandler => (_req, res, next) => {
  res.sendFile(path.join(SCRIPTS_FOLDER, name), { maxAge: CACHE_MS }, (err) => {
    if (!err || res.headersSent) return;
    console.error(`[http] ${name} is missing. Run "npm run build" in the widget folder`);
    next(new ChatError('NOT_FOUND', 'This script is not built'));
  });
};
