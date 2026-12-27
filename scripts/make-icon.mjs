// Genera build/icon.png (1024 px) da build/icon.svg; electron-builder ne ricava .icns e .ico.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const svgPath = fileURLToPath(new URL('../build/icon.svg', import.meta.url));
const pngPath = fileURLToPath(new URL('../build/icon.png', import.meta.url));

const png = new Resvg(readFileSync(svgPath), { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
writeFileSync(pngPath, png);
console.log(`build/icon.png (${png.length} byte)`);

