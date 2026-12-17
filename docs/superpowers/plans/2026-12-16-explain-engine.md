# Explain Engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static, domain-agnostic web engine that walks a beginner through a JSON-authored scenario (multiple-choice + free text) and progressively assembles Mermaid diagrams plus a personal "your model / gaps" summary, shipped with two bilingual (RU/EN) scenarios.

**Architecture:** Vanilla ES modules. A pure, DOM-free `engine.js` core (scenario loading/validation, step state machine, answer validation, gap/model computation, diagram assembly) is unit-tested in Node; a thin `render.js` DOM layer binds it to the UI; Mermaid is vendored locally (no CDN, no build step, no runtime network).

**Tech Stack:** Vanilla JavaScript (ES modules), Node 26 built-in test runner (`node --test`), Mermaid (vendored `vendor/mermaid.min.js`), HTML/CSS. No npm dependencies, no build step.

**Spec:** `docs/superpowers/specs/2026-12-16-explain-engine-design.md`

## Global Constraints

- Static, no backend, no runtime network calls; Mermaid vendored locally, so the app also works from `file://`.
- No npm dependencies, no build step; runs on GitHub Pages.
- Bilingual: every user-facing string is `{ "en": "...", "ru": "..." }`; UI chrome strings come from the i18n dictionary.
- Copy/tone: professional framing — the tool helps «pin down requirements»; avoid «новичок», «для начинающих», «объясни просто/ребёнку» in UI and scenario copy. Mechanics stay Feynman; wording stays professional.
- Deterministic: same answers → same result; no randomness, no `Date`/time in engine logic.
- Core engine modules contain zero DOM references (testable in Node); only `render.js` touches the DOM.
- Node >= 26; tests run with `node --test`.

## Review Focus

The five failure modes the spec implies but no single task's happy-path test would catch, and where each is pinned:

1. **A scenario field carries only one language** (e.g. `title` has `en` but no `ru`) → `field()` must fall back to the available language, never throw. — pinned in Task 2.
2. **Free-text answers with uppercase / punctuation / different word forms** → concept matching must be case-insensitive and tolerate surrounding punctuation; the scenario author supplies the word forms (`terms`). — pinned in Task 4.
3. **User selects wrong or extra options** → the diagram still builds from the user's actual selections, and gaps list only the *missed expected* ids (not the user's extras). — pinned in Task 5.
4. **A diagram fragment contains invalid Mermaid** → the error is contained to that diagram block; the rest of the page still renders. — pinned in Task 6.
5. **A scenario with zero steps, or a diagram that received no fragments** → no crash; renders an explicit empty state; export still produces a valid Markdown document. — pinned in Task 3 and Task 5.

---

## File Structure

```
explain-engine/
  index.html                 # shell: header, scenario picker, step area, diagram area, summary area
  css/styles.css             # styling
  js/
    i18n.js                  # UI_STRINGS (en/ru), t(lang,key), field(value,lang)
    engine.js                # pure core: loadScenario, createSession, answerChoice, answerText,
                             #   computeModel, computeGaps, assembleDiagrams
    render.js                # DOM: state, language switch, step render, feedback, mermaid render
  vendor/
    mermaid.min.js           # vendored Mermaid (IIFE/UMD, loaded as a plain <script>)
  scenarios/
    scenarios.json           # manifest: [{id, title{en,ru}, file, order}]
    mart-universal.json      # Scenario 1 (universal analytical mart/dashboard/database, RU+EN)
    bim-pipeline.json        # Scenario 2 (BIM pipeline ФЭМ→ЦИМ→ИЦММ→ОБД НСИ→ХД→витрина, RU+EN)
  tests/
    i18n.test.js
    engine.test.js
  package.json               # {"type":"module","scripts":{"test":"node --test"}}
  docs/superpowers/specs/2026-12-16-explain-engine-design.md   # spec (moved)
```

Scenario JSON schema (authoritative, used by `loadScenario`):

```jsonc
{
  "id": "string",
  "title": { "en": "...", "ru": "..." },
  "intro": { "en": "...", "ru": "..." },
  "diagrams": {                       // optional named diagram headers
    "flow":   { "header": "flowchart LR" },
    "schema": { "header": "erDiagram" }
  },
  "steps": [
    { "id": "s1", "type": "concept", "title": { "en":"","ru":"" }, "body": { "en":"","ru":"" },
      "reveal": { "diagram": "flow", "fragment": "ФЭМ --> ЦИМ" } },                 // reveal optional
    { "id": "s2", "type": "choice", "question": { "en":"","ru":"" },
      "options": [ { "id":"fem", "label": {"en":"","ru":""} } ],
      "expected": ["fem","cim"], "hint": { "en":"","ru":"" }, "model_answer": { "en":"","ru":"" },
      "reveal": { "diagram": "flow", "fragment": "ЦИМ --> ИЦММ" } },                // reveal optional
    { "id": "s3", "type": "text", "question": { "en":"","ru":"" },
      "concepts": [ { "id":"masterdata", "terms": { "en":["master data","reference data"],
                                                    "ru":["справочник","справочники","НСИ"] } } ],
      "hint": { "en":"","ru":"" }, "model_answer": { "en":"","ru":"" } }
  ]
}
```

A `reveal` (on concept/choice steps) appends `fragment` to the named diagram and renders that diagram after the step. Text steps carry no reveal (free text is not diagram material).

---

## Task 1: Scaffold, vendored Mermaid, test harness

**Files:**
- Create: `package.json`, `index.html` (minimal shell), `css/styles.css`, `vendor/` (dir), `scenarios/` (dir), `tests/` (dir), `js/` (dir)

**Interfaces:**
- Produces: a git repo with `npm test` → `node --test` running and a smoke test passing; `vendor/mermaid.min.js` present.

- [ ] **Step 1: Initialize the repo and package.json**

```bash
cd /workspace/explain-engine && git init -q && \
printf '{\n  "name": "explain-engine",\n  "type": "module",\n  "scripts": { "test": "node --test" }\n}\n' > package.json
```

- [ ] **Step 2: Download and vendor Mermaid**

```bash
curl -sL -o vendor/mermaid.min.js https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js && \
wc -c vendor/mermaid.min.js
```
Expected: file ~2.5–3 MB, non-empty.

- [ ] **Step 3: Write a smoke test that fails**

Create `tests/smoke.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('engine module is importable', () => {
  assert.fail('engine.js not created yet');
});
```

- [ ] **Step 4: Run it to verify it fails**

Run: `npm test`
Expected: FAIL with "engine.js not created yet".

- [ ] **Step 5: Add a stub `js/engine.js` and flip the test to a passing assertion**

Create `js/engine.js` exporting `const VERSION = '0.1.0'`. Change the test to:
```js
import { VERSION } from '../js/engine.js';
test('engine module is importable', () => { assert.equal(VERSION, '0.1.0'); });
```

- [ ] **Step 6: Run to verify pass, then commit**

Run: `npm test` → PASS.
```bash
git add -A && git commit -m "scaffold explain-engine with vendored mermaid and node test harness"
```

---

## Task 2: i18n module

**Files:**
- Create: `js/i18n.js`, `tests/i18n.test.js`

**Interfaces:**
- Produces:
  - `export const UI_STRINGS = { en: {...}, ru: {...} }` — keys: `appTitle`, `chooseScenario`, `start`, `next`, `back`, `restart`, `yourModel`, `gaps`, `finalDiagram`, `hint`, `modelSays`, `missedOptions`, `missedConcepts`, `language`, `emptyDiagram`.
  - `export function t(lang, key)` → string; unknown key/lang falls back to `en`, then to the key itself.
  - `export function field(value, lang)` → string; if `value` is a plain string, return it unchanged; if `{en,ru}`, return `value[lang] ?? value.en ?? ''`.

- [ ] **Step 1: Write failing tests**

`tests/i18n.test.js`:
```js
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
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/i18n.test.js`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `js/i18n.js`**

`UI_STRINGS` with the en/ru pairs for the keys above; `t` and `field` per the signatures. No DOM, no side effects.

- [ ] **Step 4: Run to verify pass, then commit**

Run: `node --test tests/i18n.test.js` → PASS.
```bash
git add js/i18n.js tests/i18n.test.js && git commit -m "add i18n module (en/ru dictionaries and field resolver)"
```

---

## Task 3: Scenario loader + validation + session state machine

**Files:**
- Modify: `js/engine.js`
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: `field` (from Task 2 is NOT required here — loader validates structure only; i18n resolution is the renderer's job).
- Produces:
  - `export function loadScenario(jsonText)` → `Scenario` (parsed object). Throws `Error` with a descriptive message when: not valid JSON, missing `id`/`title`/`steps`, `steps` not an array, or any step missing `id`/`type`/`question` (for choice/text) or `title`/`body` (for concept). Allows `steps: []`.
  - `export function createSession(scenario)` → `{ scenario, stepIndex: 0, answers: {}, revealed: {} }` where `revealed` is `{ [diagramId]: string[] }` of accumulated fragments.
  - `export function currentStep(session)` → the step at `stepIndex`, or `null` when the session is past the last step.
  - `export function advance(session)` → boolean. If not at the last step, increments `stepIndex` and returns `true`; otherwise returns `false`.

- [ ] **Step 1: Write failing tests**

`tests/engine.test.js` (Task 3 block):
```js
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
```

- [ ] **Step 2: Run to verify fail**

Run: `node --test tests/engine.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement the four functions in `js/engine.js`**

Pure functions only. `loadScenario` validates with `JSON.parse` + field checks; `createSession`/`currentStep`/`advance` per the signatures above.

- [ ] **Step 4: Run to verify pass, then commit**

Run: `node --test tests/engine.test.js` → PASS.
```bash
git add js/engine.js tests/engine.test.js && git commit -m "add scenario loader and session state machine"
```

---

## Task 4: Answer validation (choice + free-text concept matching)

**Files:**
- Modify: `js/engine.js`, `tests/engine.test.js`

**Interfaces:**
- Consumes: `Session` from Task 3.
- Produces:
  - `export function answerChoice(session, stepId, selectedIds)` → `{ missed: string[], expected: string[] }`. Records `session.answers[stepId] = selectedIds`. `missed` = expected ids not present in `selectedIds`.
  - `export function answerText(session, stepId, text, lang)` → `{ matched: string[], missed: string[] }`. For each concept, normalizes the user text and each term in `concept.terms[lang]` to lowercase and checks substring containment; concept is `matched` if any of its terms is found, else `missed`. Records the result. `lang` falls back to `en`.

- [ ] **Step 1: Write failing tests**

```js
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
```

- [ ] **Step 2: Run to verify fail**

Run: `node --test tests/engine.test.js`
Expected: FAIL (functions missing).

- [ ] **Step 3: Implement `answerChoice` and `answerText`**

Substring match: `user.toLowerCase().includes(term.toLowerCase())`. `answerText` iterates concepts, marks matched on first term hit, collects missed. No stemming.

- [ ] **Step 4: Run to verify pass, then commit**

Run: `node --test tests/engine.test.js` → PASS.
```bash
git add js/engine.js tests/engine.test.js && git commit -m "add choice and free-text answer validation"
```

---

## Task 5: Personal result (model + gaps) and diagram assembly

**Files:**
- Modify: `js/engine.js`, `tests/engine.test.js`

**Interfaces:**
- Consumes: `answerChoice`/`answerText` results stored in `session.answers`; `reveal` on each step.
- Produces:
  - `export function computeModel(session)` → `{ choices: string[], concepts: string[] }` — aggregated ids the user selected across choice steps, and concept ids they matched across text steps (each id once, in first-seen order).
  - `export function computeGaps(session)` → `{ choices: string[], concepts: string[] }` — missed expected option ids (choice steps) and missed concept ids (text steps), in first-seen order.
  - `export function applyReveal(session, step)` → boolean. If the step has a `reveal`, append `reveal.fragment` to `session.revealed[reveal.diagram]` (create the array if absent) and return `true`; else `false`.
  - `export function assembleDiagrams(scenario, session)` → `{ [diagramId]: string }`. For each diagram in `scenario.diagrams`, join its `header` + `\n` + the accumulated fragments (from `session.revealed[diagramId]`, if any). Diagrams with no fragments return just the header.
  - `export function buildExportMarkdown(scenario, session, lang)` → `string`. Returns a Markdown document: title + intro; one ` ```mermaid ` block per diagram from `assembleDiagrams`; a «Методология» section with each concept step's title/body and each choice/text step's `model_answer` (via `field()`); a «Ваш результат» section listing `computeModel` selections/named concepts and `computeGaps` misses.

- [ ] **Step 1: Write failing tests**

```js
test('computeModel and computeGaps aggregate answers', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, steps:[
    { id:'s1', type:'choice', question:{en:'Q'}, options:[{id:'a',label:{en:'A'}},{id:'b',label:{en:'B'}}], expected:['a','b'] },
    { id:'s2', type:'text', question:{en:'Q'}, concepts:[{id:'md', terms:{en:['master data']}}, {id:'etl', terms:{en:['etl']}}] } ]}));
  const s = createSession(sc);
  answerChoice(s, 's1', ['a']);            // misses 'b'
  answerText(s, 's2', 'etl only', 'en');   // matches 'etl', misses 'md'
  assert.deepEqual(computeModel(s), { choices:['a'], concepts:['etl'] });
  assert.deepEqual(computeGaps(s), { choices:['b'], concepts:['md'] });
});
test('assembleDiagrams joins header and revealed fragments, skips missing diagrams', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, diagrams:{ flow:{header:'flowchart LR'} },
    steps:[ {id:'s1', type:'concept', title:{en:'A'}, body:{en:'B'}, reveal:{diagram:'flow', fragment:'A --> B'}} ] }));
  const s = createSession(sc);
  applyReveal(s, currentStep(s));
  assert.equal(assembleDiagrams(sc, s).flow, 'flowchart LR\nA --> B');
});
test('assembleDiagrams returns header only when no fragments', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, diagrams:{ flow:{header:'flowchart LR'} }, steps:[] }));
  assert.equal(assembleDiagrams(sc, createSession(sc)).flow, 'flowchart LR');
});
test('buildExportMarkdown includes diagram, methodology and gaps', () => {
  const sc = loadScenario(JSON.stringify({ id:'x', title:{en:'T'}, diagrams:{ flow:{header:'flowchart LR'} },
    steps:[ {id:'s1', type:'concept', title:{en:'Why'}, body:{en:'Because'}, reveal:{diagram:'flow', fragment:'A --> B'}},
            {id:'s2', type:'text', question:{en:'Q'}, concepts:[{id:'md', terms:{en:['master data']}}], model_answer:{en:'MD is...'}} ]}));
  const s = createSession(sc);
  applyReveal(s, currentStep(s));
  answerText(s, 's2', 'no match', 'en');
  const md = buildExportMarkdown(sc, s, 'en');
  assert.ok(md.includes('```mermaid'));
  assert.ok(md.includes('flowchart LR'));
  assert.ok(md.includes('Because'));
  assert.ok(md.includes('MD is...'));
  assert.ok(md.includes('md'));
});
```

- [ ] **Step 2: Run to verify fail** → `node --test tests/engine.test.js` → FAIL.

- [ ] **Step 3: Implement the four functions** — pure; no Mermaid rendering here (that is `render.js`).

- [ ] **Step 4: Run to verify pass, then commit**

```bash
git add js/engine.js tests/engine.test.js && git commit -m "add personal model/gap computation and diagram assembly"
```

---

## Task 6: UI rendering and wiring

**Files:**
- Create: `js/render.js`
- Modify: `index.html`, `css/styles.css`

**Interfaces:**
- Consumes: `loadScenario`, `createSession`, `currentStep`, `advance`, `answerChoice`, `answerText`, `computeModel`, `computeGaps`, `applyReveal`, `assembleDiagrams` (engine); `t`, `field`, `UI_STRINGS` (i18n); global `window.mermaid` (vendored).
- Produces: a working single-page app — scenario picker from `scenarios/scenarios.json`, RU/EN language toggle, step-by-step flow, immediate soft feedback (hint + "model says"), progressive Mermaid rendering per named diagram, and a final summary (diagrams + "your model" + gaps). No new exports consumed by later tasks.

- [ ] **Step 1: Write a DOM smoke check (fails until render.js exists)**

`tests/render.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('render.js exports a mount function', async () => {
  const m = await import('../js/render.js');
  assert.equal(typeof m.mount, 'function');
});
```

- [ ] **Step 2: Run to verify fail** → `node --test tests/render.test.js` → FAIL.

- [ ] **Step 3: Implement `render.js` (exports `mount(rootEl)`) and the HTML/CSS shell**

`mount(rootEl)` sets up: language state + toggle; fetch `scenarios/scenarios.json` and render the picker; on selection fetch the scenario, `loadScenario` + `createSession`; render the current step by type (`concept`/`choice`/`text`); on answer call `answerChoice`/`answerText` then `applyReveal`, show the hint + `model_answer` immediately (soft, no scoring), and re-render the diagram for any revealed diagram via `mermaid.render` (each named diagram in its own container; wrap `mermaid.render` in try/catch and show a per-diagram error box on failure — this pins Review Focus #4); on the last step render `assembleDiagrams` + `computeModel` + `computeGaps`. Handle `steps: []` and empty diagrams with the `emptyDiagram` UI string (Review Focus #5). Add an «Export / Скачать» button that calls `buildExportMarkdown(scenario, session, lang)` and triggers a `Blob` download named `scenario-<id>-<lang>.md`; optionally serialize each rendered diagram's SVG for image download.

- [ ] **Step 4: Manual verification**

Run a static server and exercise the full loop in a browser:
```bash
cd /workspace/explain-engine && python3 -m http.server 8000 &
```
Then verify with a browser tool (or `curl` the served `index.html` and scenario JSON to confirm 200s). Confirm: pick scenario → toggle RU/EN → walk steps → diagram grows → final summary shows model + gaps. Note: full visual confirmation is manual; the automated `node --test` gate is the render.js export smoke test.

- [ ] **Step 5: Commit**

```bash
git add js/render.js index.html css/styles.css tests/render.test.js && git commit -m "add UI rendering and engine wiring"
```

---

## Task 7: Scenario 1 — universal analytical mart/dashboard/database (RU+EN)

**Files:**
- Create: `scenarios/mart-universal.json`
- Modify: `scenarios/scenarios.json`

**Interfaces:**
- Produces: a scenario JSON valid under the Task 3 schema, `id: "mart-universal"`, teaching: sources → staging → dimensional model (facts/dimensions, star schema) → analytical data mart → dashboard → change management (schema migration/versioning), at the three schema levels (conceptual → logical → physical). Uses named diagrams `flow` (data flow) and `schema` (erDiagram). All text bilingual.

- [ ] **Step 1: Research methodology (one subagent)**

Dispatch a research subagent to collect Kimball dimensional-modeling best practices (fact/dimension, grain, surrogate keys, star vs snowflake, slowly-changing dimensions) and the "BI as product" framing from the DataLens book; have it write a short on-disk brief (not into context). Use this brief to author the scenario steps.

- [ ] **Step 2: Author the scenario JSON**

Write `mart-universal.json` with ≥ 6 steps mixing `concept`, `choice`, and `text`; each `choice` has `expected`; each `text` has `concepts` with `en` and `ru` terms; `reveal` fragments build `flow` and `schema` diagrams. Copy uses professional framing («сформулируйте своими словами», «зафиксируйте требования», «что не названо — подсветим») — never «новичок»/«для начинающих».

- [ ] **Step 3: Validate and register in the manifest**

```bash
node --input-type=module -e "import {loadScenario} from './js/engine.js'; import {readFileSync} from 'node:fs'; loadScenario(readFileSync('scenarios/mart-universal.json','utf8')); console.log('scenario valid');"
```
Expected: `scenario valid`. Add `{ id:"mart-universal", title:{en:"...",ru:"..."}, file:"scenarios/mart-universal.json", order:1 }` to `scenarios/scenarios.json`.

- [ ] **Step 4: Manual pass in the browser** (load scenario, walk it, check diagrams and bilingual toggle), then commit.

```bash
git add scenarios/mart-universal.json scenarios/scenarios.json && git commit -m "add universal analytical data-mart scenario (ru/en)"
```

---

## Task 8: Scenario 2 — BIM pipeline (RU+EN)

**Files:**
- Create: `scenarios/bim-pipeline.json`
- Modify: `scenarios/scenarios.json`

**Interfaces:**
- Produces: scenario `id: "bim-pipeline"` teaching the data flow ФЭМ → ЦИМ → ИЦММ → ОБД НСИ → аналитическое хранилище → витрина данных проекта, plus conceptual/logical/physical modeling and change management. Named diagrams `flow` (the pipeline) and `schema`. Bilingual.

- [ ] **Step 1: Draft the entity list** (ФЭМ = финансово-экономическая модель; ЦИМ = BIM/IFC, LOD 300, структура проекта; ИЦММ = изыскания/местоположение + наложение 3D; ОБД НСИ = справочники/мастер-данные; ХД; витрина) and author `bim-pipeline.json` with the same step mix and professional framing as Task 7.

- [ ] **Step 2: Validate** (same `loadScenario` one-liner with `bim-pipeline.json`), register in `scenarios/scenarios.json` (order: 2).

- [ ] **Step 3: Manual pass + commit; flag domain terms for owner review**

```bash
git add scenarios/bim-pipeline.json scenarios/scenarios.json && git commit -m "add bim-pipeline scenario (ru/en)"
```

After this task, hand the draft entity list to the owner for correction of domain terms (ФЭМ/ЦИМ/ИЦММ/ОБД НСИ, LOD 300).

---

## Self-Review Notes

- **Spec coverage:** engine (goals 1–3, 5), i18n (goal 5, constraint), scenarios 1 & 2 (goal 4), seam for option C — the seam is implicit (JSON schema + `field()`; the LLM generator would emit scenario JSON, so no v1 code is needed; noted, not a task). Diagram-chooser helper is spec §10 = v2, out of scope here.
- **Proportion:** the plan states interfaces and test assertions, not function bodies; the only bodies shown are the trivial ones the signatures don't determine (validation throws, substring match).
- **Type consistency:** `Session.revealed` is `{diagramId: string[]}` everywhere; `answerText`/`answerChoice` record into `session.answers`; `assembleDiagrams` reads `session.revealed` — names consistent across tasks 3, 4, 5, 6.
