import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync } from 'node:fs';

mkdirSync('dist/renderer', { recursive: true });

await build({
  entryPoints: ['src/renderer/app.js'],
  outfile: 'dist/renderer/app.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  loader: { '.txt': 'text' },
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

for (const file of ['index.html', 'styles.css']) {
  cpSync(`src/renderer/${file}`, `dist/renderer/${file}`);
}
for (const dir of ['css', 'fonts', 'locales', 'img']) {
  const from = `src/renderer/${dir}`;
  if (existsSync(from)) cpSync(from, `dist/renderer/${dir}`, { recursive: true });
}
