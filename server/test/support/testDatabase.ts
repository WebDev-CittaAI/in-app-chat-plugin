import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { inject } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/data/database';

/** Each test file gets its own empty database, so files can run at the same time. */
export async function openTestDatabase(): Promise<void> {
  await connectDatabase(inject('mongoUrlTemplate').replace('DATABASE', `test-${randomUUID()}`));
}

export async function closeTestDatabase(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await disconnectDatabase();
}
