import type { Participant } from '../chat/wire';

/** Websites may leave out names. The id still tells people apart. */
export const nameOf = (person: Participant | undefined): string => person?.name || person?.userId || 'Customer';
