import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Types } from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConversationModel } from '../../src/data/conversationModel';
import { MessageModel } from '../../src/data/messageModel';
import { closeTestDatabase, openTestDatabase } from '../support/testDatabase';

beforeAll(openTestDatabase);
afterAll(closeTestDatabase);

const id = new Types.ObjectId();

describe.each([['Message', MessageModel as any], ['Conversation', ConversationModel as any]])('%s without a siteId', (_name, Model) => {
  it.each<[string, () => Promise<unknown>]>([
    ['find', () => Model.find({ _id: id })],
    ['findById', () => Model.findById(id)],
    ['findOne', () => Model.findOne({ _id: id })],
    ['exists', () => Model.exists({ _id: id })],
    ['countDocuments', () => Model.countDocuments({})],
    ['distinct', () => Model.distinct('_id')],
    ['updateOne', () => Model.updateOne({ _id: id }, { x: 1 })],
    ['updateMany', () => Model.updateMany({}, { x: 1 })],
    ['findOneAndUpdate', () => Model.findOneAndUpdate({ _id: id }, { x: 1 })],
    ['replaceOne', () => Model.replaceOne({ _id: id }, {})],
    ['deleteOne', () => Model.deleteOne({ _id: id })],
    ['deleteMany', () => Model.deleteMany({})],
    ['aggregate', () => Model.aggregate([{ $match: { _id: id } }])],
    ['an empty aggregate', () => Model.aggregate([])],
    ['estimatedDocumentCount', () => Model.estimatedDocumentCount()],
    ['bulkWrite', () => Model.bulkWrite([{ deleteMany: { filter: {} } }])],
  ])('refuses %s', async (_operation, run) => {
    await expect(run()).rejects.toThrow('without a siteId');
  });

  it.each([{ $ne: null }, { $exists: true }, { $in: [id] }, null, '', 'not-an-id'])('refuses %o as the site', async (siteId) => {
    await expect(Model.find({ siteId })).rejects.toThrow('without a siteId');
  });

  it('refuses to store a record', async () => {
    await expect(Model.create({})).rejects.toThrow('siteId');
  });

  it('allows a query that names one site', async () => {
    await expect(Model.find({ siteId: id })).resolves.toEqual([]);
  });

  it('starts every index with siteId, apart from the built-in _id one', async () => {
    const indexes = Object.values(await Model.collection.indexInformation()) as [string, number][][];
    const firstFields = indexes.map((fields) => fields[0][0]).filter((field) => field !== '_id');
    expect(firstFields.length).toBeGreaterThan(0);
    expect(new Set(firstFields)).toEqual(new Set(['siteId']));
  });
});

it('a stored record can never be moved to another site', async () => {
  const siteId = new Types.ObjectId();
  const message = await MessageModel.create({ siteId, conversationId: id, senderId: 'u', senderRole: 'member', body: 'x' });
  await MessageModel.updateOne({ _id: message._id, siteId }, { siteId: new Types.ObjectId() } as never);
  expect(await MessageModel.countDocuments({ _id: message._id, siteId })).toBe(1);
});

describe('source code rules', () => {
  const src = path.resolve(__dirname, '../../src');
  const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
  const filesMatching = (pattern: RegExp) => files.filter((f) => pattern.test(readFileSync(path.join(src, f), 'utf8')));

  it('only the data folder uses the models as values', () => {
    const users = filesMatching(/\b(Message|Conversation|Site|SiteKey)Model\b/);
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((f) => !f.startsWith('data/'))).toEqual([]);
  });

  it('only siteChannel builds room names, joins rooms or sends to them', () => {
    expect(filesMatching(/`site:|\bio\.(to|in|emit)\(|socket\.(to|join|broadcast)\b/)).toEqual(['live/siteChannel.ts']);
  });
});
