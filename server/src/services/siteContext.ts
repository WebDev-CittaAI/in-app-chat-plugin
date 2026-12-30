import { siteData, type SiteData } from '../data/siteData';
import type { Identity } from '../identity/identity';
import type { PresenceState, PresenceTracker } from '../live/presence';
import type { ConsumeResult, RateLimiter, RateRuleName } from '../live/rateLimiter';
import { SiteChannel, type ChatServer } from '../live/siteChannel';
import type { SignInRules } from './signIn';
import { ChatError } from '../utils/chatError';

/** What the whole process shares. Nothing here is limited to a site. */
export type Runtime = {
  io: ChatServer;
  signInRules: SignInRules;
  presence: PresenceTracker;
  rateLimiter: RateLimiter;
};

/**
 * What one signed-in person's request may use: their identity, plus data, live events, presence
 * and rate limits already tied to their site. Services take this and never the Runtime, so they
 * have no way to name another site.
 */
export type SiteContext = {
  me: Identity;
  data: SiteData;
  channel: SiteChannel;
  presenceOf(userId: string): PresenceState;
  /** Throws RATE_LIMITED when this person has used up their allowance. */
  limit(rule: RateRuleName): void;
};

export function createSiteContext(runtime: Runtime, me: Identity): SiteContext {
  const { siteId } = me;
  return {
    me,
    data: siteData(siteId),
    channel: new SiteChannel(runtime.io, siteId),
    presenceOf: (userId) => runtime.presence.stateOf({ siteId, userId }),
    limit: (rule) => assertAllowed(runtime.rateLimiter.consume(rule, me)),
  };
}

function assertAllowed(result: ConsumeResult): void {
  if (!result.ok) throw new ChatError('RATE_LIMITED', 'Too many requests. Slow down', result.retryAfterMs);
}
