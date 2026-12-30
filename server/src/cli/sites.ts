import 'dotenv/config';
import { loadToolConfig } from '../config/env';
import { connectDatabase, disconnectDatabase } from '../data/database';
import { helpText, runSiteCommand } from './siteCommands';

/** Manages sites and keys until there is an admin page. Works while the server is running. */
async function main(args: string[]): Promise<void> {
  if (args.length === 0 || args[0] === 'help') return console.log(helpText());
  const { mongoUrl, ...settings } = loadToolConfig();
  await connectDatabase(mongoUrl);
  try {
    console.log(await runSiteCommand(args, settings));
  } finally {
    await disconnectDatabase();
  }
}

main(process.argv.slice(2)).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
