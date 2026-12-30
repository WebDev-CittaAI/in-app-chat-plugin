import { z } from 'zod';
import { MAX_NAME_LENGTH, MAX_USER_ID_LENGTH } from '../config/limits';
import { ROLES } from './roles';

/** Printable text only: the id becomes part of room names, rate-limit keys and log lines. */
export const UserIdSchema = z.string().trim().min(1).max(MAX_USER_ID_LENGTH).regex(/^[^\p{C}]+$/u);
export const RoleSchema = z.enum(ROLES);
export const NameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);
