import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('DOM Audit: all element IDs referenced in src/main.js exist in index.html', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');

  const ids = [...new Set([...js.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
  assert.ok(ids.length > 30, 'Expected at least 30 DOM IDs');

  const missing = ids.filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], `Missing DOM IDs in index.html: ${missing.join(', ')}`);

  // Also check dynamic rel/seat IDs
  for (let i = 0; i < 4; i++) {
    assert.ok(html.includes(`id="lobby-seat-${i}"`), `Missing lobby-seat-${i}`);
    assert.ok(html.includes(`id="badge-rel-${i}"`), `Missing badge-rel-${i}`);
    assert.ok(html.includes(`id="name-rel-${i}"`), `Missing name-rel-${i}`);
    assert.ok(html.includes(`id="meta-rel-${i}"`), `Missing meta-rel-${i}`);
    assert.ok(html.includes(`id="dealer-rel-${i}"`), `Missing dealer-rel-${i}`);
    assert.ok(html.includes(`id="first-rel-${i}"`), `Missing first-rel-${i}`);
    assert.ok(html.includes(`id="bubble-rel-${i}"`), `Missing bubble-rel-${i}`);
    assert.ok(html.includes(`id="banter-bubble-rel-${i}"`), `Missing banter-bubble-rel-${i}`);
    assert.ok(html.includes(`id="trick-rel-${i}"`), `Missing trick-rel-${i}`);
    if (i > 0) {
      assert.ok(html.includes(`id="cards-rel-${i}"`), `Missing cards-rel-${i}`);
      assert.ok(html.includes(`id="drink-rel-${i}"`), `Missing drink-rel-${i}`);
    }
  }
});
