import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const BYTES_PER_KB = 1024;
const inThisFolder = (path) => fileURLToPath(new URL(path, import.meta.url));
const inKb = (bytes) => `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;

/** Each one is a single file, so a website needs only one script tag. */
const SCRIPTS = { 'widget.js': 'src/index.ts', 'inbox.js': 'src/inbox/index.ts' };

for (const [name, entry] of Object.entries(SCRIPTS)) {
  const outfile = inThisFolder(`dist/${name}`);
  await build({
    entryPoints: [inThisFolder(entry)],
    outfile,
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['chrome100', 'firefox101', 'safari16.4'],
  });
  const code = readFileSync(outfile);
  console.log(`Built widget/dist/${name}: ${inKb(code.length)}, ${inKb(gzipSync(code).length)} compressed`);
}
