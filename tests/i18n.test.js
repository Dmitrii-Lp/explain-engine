import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t, field } from '../js/i18n.js';

test('t resolves a key for ru', () => assert.equal(t('ru', 'next'), 'Далее'));
test('t falls back to en for unknown lang', () => assert.equal(t('zz', 'next'), 'Next'));
test('t falls back to the key for unknown key', () => assert.equal(t('en', 'nope'), 'nope'));
test('field returns plain string unchanged', () => assert.equal(field('plain', 'ru'), 'plain'));
test('field resolves {en,ru} for the active lang', () => assert.equal(field({en:'Warehouse',ru:'Хранилище'}, 'ru'), 'Хранилище'));
test('field falls back to en when lang missing', () => assert.equal(field({en:'Warehouse'}, 'ru'), 'Warehouse'));
test('field returns empty string when neither lang present', () => assert.equal(field({}, 'ru'), ''));
