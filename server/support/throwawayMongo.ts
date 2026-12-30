import { existsSync } from 'node:fs';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

export type ThrowawayMongo = { urlFor(database: string): string; stop(): Promise<void> };

function findInstalledMongod(): string | undefined {
  const folders = (process.env.PATH ?? '').split(path.delimiter);
  return folders.map((folder) => path.join(folder, 'mongod')).find(existsSync);
}

/**
 * A private MongoDB on a free port of this computer, deleted when it stops. For tests and the
 * demo only. Uses the installed `mongod` when there is one, otherwise it downloads its own copy.
 */
export async function startThrowawayMongo(): Promise<ThrowawayMongo> {
  const systemBinary = findInstalledMongod();
  // Any recent version will do, so don't warn that the installed one is not the default.
  process.env.MONGOMS_SYSTEM_BINARY_VERSION_CHECK ??= 'false';
  const server = await MongoMemoryServer.create({
    instance: { ip: '127.0.0.1' },
    binary: systemBinary ? { systemBinary, checkMD5: false } : {},
  });
  return {
    urlFor: (database) => server.getUri(database),
    stop: async () => void (await server.stop()),
  };
}
