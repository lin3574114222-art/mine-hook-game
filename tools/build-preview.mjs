import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const result = await build({
  entryPoints: [path.join(root, 'preview/src/main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2019'],
  minify: true,
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const template = await readFile(path.join(root, 'preview/template.html'), 'utf8');
const html = template.replace('/*__APP_BUNDLE__*/', () => js);
await writeFile(path.join(root, 'preview/index.html'), html);
console.log(`preview/index.html 已生成（内联脚本 ${(js.length / 1024).toFixed(1)} KB）`);
