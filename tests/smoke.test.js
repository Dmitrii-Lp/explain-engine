import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../js/engine.js';

test('engine module is importable', () => {
  assert.equal(VERSION, '0.1.0');
});
