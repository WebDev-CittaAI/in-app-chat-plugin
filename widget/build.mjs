import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const BYTES_PER_KB = 1024;
const inThisFolder = (path) => fileURLToPath(new URL(path, import.meta.url));
const inKb = (bytes) => `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;

/** Everything in one file, so a website needs only one script tag. */
const outfile = inThisFolder('dist/widget.js');
await build({
  entryPoints: [inThisFolder('src/index.ts')],
  outfile,
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome100', 'firefox101', 'safari16.4'],
});

const code = readFileSync(outfile);
console.log(`Built widget/dist/widget.js: ${inKb(code.length)}, ${inKb(gzipSync(code).length)} compressed`);
