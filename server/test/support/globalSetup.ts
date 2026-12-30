import type { TestProject } from 'vitest/node';
import { startThrowawayMongo } from '../../support/throwawayMongo';

declare module 'vitest' {
  export interface ProvidedContext {
    /** A throwaway MongoDB, with DATABASE where the database name goes. */
    mongoUrlTemplate: string;
  }
}

/** One throwaway MongoDB for the whole run. Nothing in the environment can point tests elsewhere. */
export default async function setup(project: TestProject) {
  const mongo = await startThrowawayMongo();
  project.provide('mongoUrlTemplate', mongo.urlFor('DATABASE'));
  return () => mongo.stop();
}
