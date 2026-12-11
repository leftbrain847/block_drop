#!/usr/bin/env node
// Build Block Drop as one self-contained page: dist/block-drop.html (CSS and JS inlined, nothing fetched).
//   node scripts/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BUILD = { src: 'src', out: 'dist/block-drop.html', modules: ['engine.mjs', 'gesture.mjs', 'dial.mjs', 'settings.mjs', 'ui.mjs'] };

// Turns the ES modules into one classic script: drops local imports and `export` keywords, wraps it in a scope.
export function bundle(sources) {
  const body = sources
    .map((s) => s.replace(/^import\s[^;]+from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '').replace(/^export\s+(?=(const|function|let|class)\b)/gm, ''))
    .join('\n');
  return `(() => {\n'use strict';\n${body}\n})();`;
}

export function build(root) {
  const src = (f) => readFileSync(join(root, BUILD.src, f), 'utf8');
  const script = bundle(BUILD.modules.map(src));
  if (script.includes('</script')) throw new Error('script text contains </script');
  const html = src('page.html').replace('/*STYLE*/', () => src('style.css').trim()).replace('/*SCRIPT*/', () => script);
  const out = join(root, BUILD.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  console.log(`built: ${build(root)}`);
}
