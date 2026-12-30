import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/data/database';
import { mongo } from '../../src/data/mongo';
import { createSite } from '../../src/data/siteRepository';
import { siteData } from '../../src/data/siteData';

const OWN_COLLECTIONS = ['conversations', 'messages', 'sites', 'site_keys', 'users'];
const url = inject('mongoUrlTemplate').replace('DATABASE', `website-${randomUUID()}`);

/** A website that already keeps its own data in the database the chat is given. */
beforeAll(async () => {
  const website = await mongoose.createConnection(url).asPromise();
  for (const name of OWN_COLLECTIONS) await website.collection(name).insertMany([{ own: 1 }, { own: 2 }]);
  await website.close();
  await connectDatabase(url);
});
afterAll(async () => {
  await mongo.connection.dropDatabase();
  await disconnectDatabase();
});

it('fits into the database of a website without touching what is there', async () => {
  const site = await createSite({ slug: 'shop', name: 'Shop', allowedOrigins: [] });
  const asha = { userId: 'asha', role: 'member' as const, name: 'Asha', joinedAt: new Date(), lastReadAt: null };
  await siteData(site.id).conversations.create({ createdBy: asha, subject: null });
  const db = mongo.connection;
  for (const name of OWN_COLLECTIONS) {
    expect(await db.collection(name).find({}, { projection: { _id: 0 } }).toArray()).toEqual([{ own: 1 }, { own: 2 }]);
    expect(await db.collection(name).indexes()).toHaveLength(1); // only MongoDB's own
  }
});

it('gives everything of its own the same prefix', async () => {
  const names = (await mongo.connection.db!.listCollections().toArray()).map((c) => c.name);
  const added = names.filter((name) => !OWN_COLLECTIONS.includes(name)).sort();
  expect(added).toEqual(['in_app_chat_conversations', 'in_app_chat_messages', 'in_app_chat_site_keys', 'in_app_chat_sites']);
});
