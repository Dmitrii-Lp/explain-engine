import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScenario, createSession, currentStep, advance } from '../js/engine.js';

const good = JSON.stringify({ id:'x', title:{en:'T',ru:'Т'}, steps:[] });
test('loadScenario accepts empty steps', () => assert.equal(loadScenario(good).id, 'x'));
test('loadScenario throws on invalid JSON', () => assert.throws(() => loadScenario('{'), /JSON/));
test('loadScenario throws when steps missing', () => assert.throws(() => loadScenario('{"id":"x","title":{"en":"T"}}'), /steps/));
test('loadScenario throws when a step has no type', () => assert.throws(() => loadScenario('{"id":"x","title":{"en":"T"},"steps":[{"id":"s1"}]}'), /type/));
test('createSession starts at step 0 with empty answers/revealed', () => {
  const s = createSession(loadScenario(good));
  assert.equal(s.stepIndex, 0); assert.deepEqual(s.answers, {}); assert.deepEqual(s.revealed, {});
});
test('advance moves forward and stops at the end', () => {
  const sc = loadScenario('{"id":"x","title":{"en":"T"},"steps":[{"id":"a","type":"concept","title":{"en":"A"},"body":{"en":"B"}},{"id":"b","type":"concept","title":{"en":"A"},"body":{"en":"B"}}]}');
  const s = createSession(sc);
  assert.equal(currentStep(s).id, 'a');
  assert.equal(advance(s), true);
  assert.equal(currentStep(s).id, 'b');
  assert.equal(advance(s), false);
  assert.equal(currentStep(s), null);
});
