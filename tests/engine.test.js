import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScenario, createSession, currentStep, advance, answerChoice, answerText } from '../js/engine.js';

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

test('answerChoice records answer and reports missed expected', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, steps:[
    { id:'s1', type:'choice', question:{en:'Q'}, options:[{id:'a',label:{en:'A'}},{id:'b',label:{en:'B'}},{id:'c',label:{en:'C'}}], expected:['a','b'] }]}));
  const s = createSession(sc);
  const r = answerChoice(s, 's1', ['a']);
  assert.deepEqual(r.missed, ['b']); assert.deepEqual(r.expected, ['a','b']);
  assert.deepEqual(s.answers.s1, ['a']);
});
test('answerText matches case-insensitively and lists missed concepts', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, steps:[
    { id:'s1', type:'text', question:{en:'Q'},
      concepts:[ {id:'md', terms:{en:['master data','reference data'], ru:['справочник','НСИ']}},
                 {id:'etl', terms:{en:['etl','extract']}} ] }]}));
  const s = createSession(sc);
  const r = answerText(s, 's1', 'The ETL extracts MASTER DATA nightly', 'en');
  assert.deepEqual(r.matched.sort(), ['md','etl'].sort());
  assert.deepEqual(r.missed, []);
});
test('answerText reports missed when term absent', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, steps:[
    { id:'s1', type:'text', question:{en:'Q'}, concepts:[{id:'md', terms:{en:['master data']}}] }]}));
  const r = answerText(createSession(sc), 's1', 'nothing here', 'en');
  assert.deepEqual(r.matched, []); assert.deepEqual(r.missed, ['md']);
});
