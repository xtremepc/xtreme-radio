import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync } from 'node:fs';

mkdirSync('dist/renderer', { recursive: true });

await build({
  entryPoints: ['src/renderer/app.js'],
  outfile: 'dist/renderer/app.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
});

// Il preload è in sandbox: può richiedere solo 'electron'.
await build({
  entryPoints: ['src/preload/preload.js'],
  outfile: 'dist/preload.js',
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['electron'],
});

cpSync('src/renderer/index.html', 'dist/renderer/index.html');
for (const dir of ['css', 'fonts', 'locales']) {
  const from = `src/renderer/${dir}`;
  if (existsSync(from)) cpSync(from, `dist/renderer/${dir}`, { recursive: true });
}
