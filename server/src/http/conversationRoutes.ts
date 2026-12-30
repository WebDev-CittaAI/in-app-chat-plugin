import { Router } from 'express';
import { getConversation, joinAsStaff, listInbox, startConversation } from '../services/conversations';
import { listMessages } from '../services/messages';
import { markConversationRead } from '../services/receipts';
import type { Runtime } from '../services/siteContext';
import { parseInput } from '../utils/parseInput';
import { ConversationIdSchema, HistoryQuerySchema, InboxQuerySchema, StartConversationSchema } from '../utils/schemas';
import { siteRoute } from './siteRoute';

const CREATED = 201;
const OK = 200;

export function conversationRoutes(runtime: Runtime): Router {
  const router = Router();
  const route = siteRoute(runtime);
  const idFrom = (params: unknown) => parseInput(ConversationIdSchema, params).conversationId;

  router.get('/', route(async (ctx, req, res) => {
    const { items, nextCursor } = await listInbox(ctx, parseInput(InboxQuerySchema, req.query));
    res.json({ data: items, meta: { nextCursor } });
  }));

  router.post('/', route(async (ctx, req, res) => {
    const { conversation, isNew } = await startConversation(ctx, parseInput(StartConversationSchema, req.body ?? {}));
    res.status(isNew ? CREATED : OK).json({ data: conversation });
  }));

  router.get('/:conversationId', route(async (ctx, req, res) => {
    res.json({ data: await getConversation(ctx, idFrom(req.params)) });
  }));

  router.get('/:conversationId/messages', route(async (ctx, req, res) => {
    const page = await listMessages(ctx, idFrom(req.params), parseInput(HistoryQuerySchema, req.query));
    res.json({ data: page.items, meta: { hasMore: page.hasMore, nextCursor: page.nextCursor } });
  }));

  router.post('/:conversationId/participants', route(async (ctx, req, res) => {
    res.json({ data: await joinAsStaff(ctx, idFrom(req.params)) });
  }));

  router.put('/:conversationId/read', route(async (ctx, req, res) => {
    res.json({ data: await markConversationRead(ctx, idFrom(req.params)) });
  }));

  return router;
}
