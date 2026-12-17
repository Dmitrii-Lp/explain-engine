import { test } from 'node:test';
import assert from 'node:assert/strict';

test('render.js exports a mount function', async () => {
  const m = await import('../js/render.js');
  assert.equal(typeof m.mount, 'function');
});
