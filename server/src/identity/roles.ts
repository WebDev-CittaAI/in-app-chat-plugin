/** member = the client website's customer. agent and admin = its support staff. */
export const ROLES = ['member', 'agent', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = ['agent', 'admin'];

export const isStaff = (role: Role): boolean => STAFF_ROLES.includes(role);

/**
 * Whether `reader` receiving or reading a message from `sender` ticks it. A tick means "the other
 * side got it", so one support agent reading a colleague's message does not count.
 */
export const canTick = (reader: Role, sender: Role): boolean => !(isStaff(reader) && isStaff(sender));
