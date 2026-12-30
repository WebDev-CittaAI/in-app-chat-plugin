import { findActiveKeyIds } from '../data/siteKeyRepository';
import { findActiveSiteIds } from '../data/siteRepository';
import type { ChatServer } from '../live/siteChannel';
import { endSession, sessionOf } from './session';

export const RECHECK_EVERY_MS = 30_000;

/**
 * Closes live connections whose key or site was switched off. Only one pair of queries, however
 * many people are connected.
 */
export async function closeSwitchedOff(io: ChatServer): Promise<void> {
  const sessions = [...io.of('/').sockets.values()].flatMap((socket) => sessionOf(socket) ?? []);
  if (sessions.length === 0) return;
  const siteIds = new Set(sessions.map((s) => s.current.siteId));
  const keyIds = new Set(sessions.flatMap((s) => s.current.keyId ?? []));
  const [activeSites, activeKeys] = await Promise.all([findActiveSiteIds([...siteIds]), findActiveKeyIds([...keyIds])]);

  for (const socket of io.of('/').sockets.values()) {
    const current = sessionOf(socket)?.current; // read again: it may have a new key by now
    if (!current) continue;
    const { siteId, keyId } = current;
    const isSiteOff = siteIds.has(siteId) && !activeSites.has(siteId);
    const isKeyOff = keyId !== null && keyIds.has(keyId) && !activeKeys.has(keyId);
    if (isSiteOff || isKeyOff) endSession(socket);
  }
}

/** Repeats the check. If the database can't be reached, connections stay until their token ends. */
export function startRechecking(io: ChatServer, everyMs = RECHECK_EVERY_MS): () => void {
  let isRunning = false;
  const timer = setInterval(() => {
    if (isRunning) return;
    isRunning = true;
    closeSwitchedOff(io)
      .catch((err) => console.error('[ws] could not check for switched-off keys:', err))
      .finally(() => (isRunning = false));
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
