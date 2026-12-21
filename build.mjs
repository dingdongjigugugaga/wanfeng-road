import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2022'],
  outfile: path.join(root, 'dist/bundle.js'),
  minify: !watch && !process.argv.includes('--debug'),
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
  // hero GLB assets are embedded as bytes so the game still runs from file://
  loader: { '.glb': 'binary' },
};

if (watch) {
  const ctx = await (await import('esbuild')).context(options);
  await ctx.watch();
  console.log('watching src/ ...');
} else {
  const start = Date.now();
  await build(options);
  const size = fs.statSync(path.join(root, 'dist/bundle.js')).size;
  console.log(`built dist/bundle.js (${(size / 1024).toFixed(0)} kB) in ${Date.now() - start} ms`);
}
