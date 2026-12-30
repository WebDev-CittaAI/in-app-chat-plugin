import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type { TestProject } from 'vitest/node';
import { startThrowawayMongo } from '../../support/throwawayMongo';

declare module 'vitest' {
  export interface ProvidedContext {
    /** A throwaway MongoDB, with DATABASE where the database name goes. */
    mongoUrlTemplate: string;
  }
}

const BUILD_SCRIPTS = path.join(__dirname, '../../../widget/build.mjs');

/**
 * One throwaway MongoDB for the whole run. Nothing in the environment can point tests elsewhere.
 * The widget and the inbox are built here, so old files can't make the browser tests pass.
 */
export default async function setup(project: TestProject) {
  const [mongo] = await Promise.all([startThrowawayMongo(), promisify(execFile)('node', [BUILD_SCRIPTS])]);
  project.provide('mongoUrlTemplate', mongo.urlFor('DATABASE'));
  return () => mongo.stop();
}
