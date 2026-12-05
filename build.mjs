// Bundles src/app.js and inlines it into one self-contained index.html in dist/.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const out = await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'esm', target: 'es2020',
  platform: 'browser', write: false, legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = (await readFile('src/index.html', 'utf8')).replace('/*BUNDLE*/', () => js);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
await writeFile('dist/.nojekyll', '');
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
