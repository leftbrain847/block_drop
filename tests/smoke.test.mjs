// End to end: build the page from a clean tree and check it is one self-contained file that runs.
import { test } from 'node:test';
import assert from 'node:assert';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from '../scripts/build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('build makes one self-contained page', () => {
  const root = mkdtempSync(join(tmpdir(), 'bd-'));
  cpSync(join(ROOT, 'src'), join(root, 'src'), { recursive: true });
  const html = readFileSync(build(root), 'utf8');
  assert.match(html, /<title>Block Drop<\/title>/);
  assert.ok(!html.includes('/*STYLE*/') && !html.includes('/*SCRIPT*/'));
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|@import|url\(\s*['"]?https?:/i, 'nothing fetched from elsewhere');
  assert.doesNotMatch(html, /\bimport\s|\bexport\s/, 'modules were bundled');
  assert.doesNotMatch(html, /tetris/i);
  assert.doesNotMatch(html, /sprint-public/i);
  const js = html.match(/<script>([\s\S]*)<\/script>/)[1];
  new vm.Script(js); // parses
});

test('one muted tone per shape in each theme', async () => {
  const ui = readFileSync(join(ROOT, 'src/ui.mjs'), 'utf8');
  const { SHAPES } = await import('../src/engine.mjs');
  for (const theme of ['light', 'dark']) {
    const list = ui.match(new RegExp(`${theme}: \\[([^\\]]+)\\]`))[1].match(/#[0-9a-f]{6}/g);
    assert.equal(list.length, SHAPES.length);
  }
});
