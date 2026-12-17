import { field, t } from './i18n.js';

export const VERSION = '0.1.0';

export function loadScenario(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    throw new Error(`Invalid scenario: not valid JSON (${e.message})`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Invalid scenario: JSON must be an object');
  }

  for (const field of ['id', 'title', 'steps']) {
    if (!(field in parsed)) {
      throw new Error(`Invalid scenario: missing required field "${field}"`);
    }
  }

  if (!Array.isArray(parsed.steps)) {
    throw new Error('Invalid scenario: "steps" must be an array');
  }

  for (const step of parsed.steps) {
    if (typeof step !== 'object' || step === null || Array.isArray(step)) {
      throw new Error('Invalid scenario: each step must be an object');
    }
    if (!('id' in step)) {
      throw new Error('Invalid step: missing required field "id"');
    }
    if (!('type' in step)) {
      throw new Error('Invalid step: missing required field "type"');
    }
    const required = step.type === 'concept' ? ['title', 'body'] : ['question'];
    for (const field of required) {
      if (!(field in step)) {
        throw new Error(
          `Invalid step (type "${step.type}"): missing required field "${field}"`,
        );
      }
    }
  }

  return parsed;
}

export function createSession(scenario) {
  return { scenario, stepIndex: 0, answers: {}, revealed: {} };
}

export function currentStep(session) {
  if (session.stepIndex >= session.scenario.steps.length) {
    return null;
  }
  return session.scenario.steps[session.stepIndex];
}

export function advance(session) {
  if (session.stepIndex >= session.scenario.steps.length) {
    return false;
  }
  session.stepIndex += 1;
  return session.stepIndex < session.scenario.steps.length;
}

export function answerChoice(session, stepId, selectedIds) {
  session.answers[stepId] = selectedIds;
  const step = session.scenario.steps.find((s) => s.id === stepId);
  const expected = (step && step.expected) || [];
  const missed = expected.filter((id) => !selectedIds.includes(id));
  return { missed, expected };
}

export function answerText(session, stepId, text, lang) {
  const language = lang || 'en';
  const step = session.scenario.steps.find((s) => s.id === stepId);
  const concepts = (step && step.concepts) || [];
  const user = String(text || '').toLowerCase();
  const matched = [];
  const missed = [];
  for (const concept of concepts) {
    const terms = (concept.terms && concept.terms[language]) || [];
    const hit = terms.some((term) => user.includes(String(term).toLowerCase()));
    (hit ? matched : missed).push(concept.id);
  }
  const result = { matched, missed };
  session.answers[stepId] = result;
  return result;
}

function pushUnique(arr, value) {
  if (!arr.includes(value)) arr.push(value);
}

export function computeModel(session) {
  const choices = [];
  const concepts = [];
  for (const step of session.scenario.steps) {
    const answer = session.answers[step.id];
    if (answer === undefined) continue;
    if (step.type === 'choice') {
      for (const id of answer) pushUnique(choices, id);
    } else if (step.type === 'text') {
      for (const id of answer.matched) pushUnique(concepts, id);
    }
  }
  return { choices, concepts };
}

export function computeGaps(session) {
  const choices = [];
  const concepts = [];
  for (const step of session.scenario.steps) {
    const answer = session.answers[step.id];
    if (answer === undefined) continue;
    if (step.type === 'choice') {
      for (const id of step.expected || []) {
        if (!answer.includes(id)) pushUnique(choices, id);
      }
    } else if (step.type === 'text') {
      for (const id of answer.missed) pushUnique(concepts, id);
    }
  }
  return { choices, concepts };
}

export function applyReveal(session, step) {
  if (!step || !step.reveal) return false;
  const { diagram, fragment } = step.reveal;
  if (!session.revealed[diagram]) session.revealed[diagram] = [];
  session.revealed[diagram].push(fragment);
  return true;
}

export function assembleDiagrams(scenario, session, lang) {
  const out = {};
  for (const [id, diagram] of Object.entries(scenario.diagrams || {})) {
    const header = diagram.header ?? '';
    const fragments = (session.revealed[id] || []).map((fragment) => field(fragment, lang));
    out[id] = fragments.length === 0
      ? header
      : `${header}\n${fragments.join('\n')}`;
  }
  return out;
}

export function buildExportMarkdown(scenario, session, lang) {
  const L = lang || 'en';
  const lines = [];

  lines.push(`# ${field(scenario.title, L)}`);
  if (scenario.intro) {
    lines.push('');
    lines.push(field(scenario.intro, L));
  }

  const diagrams = assembleDiagrams(scenario, session, L);
  const diagramIds = Object.keys(diagrams);
  if (diagramIds.length > 0) {
    lines.push('');
    for (const id of diagramIds) {
      lines.push('```mermaid');
      lines.push(diagrams[id]);
      lines.push('```');
      lines.push('');
    }
  }

  lines.push(`## ${t(L, 'methodology')}`);
  lines.push('');
  for (const step of scenario.steps) {
    if (step.type === 'concept') {
      lines.push(`### ${field(step.title, L)}`);
      lines.push('');
      lines.push(field(step.body, L));
      lines.push('');
    } else if (step.model_answer) {
      lines.push(field(step.model_answer, L));
      lines.push('');
    }
  }

  const model = computeModel(session);
  const gaps = computeGaps(session);
  lines.push(`## ${t(L, 'yourResult')}`);
  lines.push('');
  lines.push(`**${t(L, 'yourModel')}**`);
  lines.push('');
  if (model.choices.length) lines.push(`- ${t(L, 'selectedChoices')}: ${model.choices.join(', ')}`);
  if (model.concepts.length) lines.push(`- ${t(L, 'namedConcepts')}: ${model.concepts.join(', ')}`);
  lines.push('');
  lines.push(`**${t(L, 'gaps')}**`);
  lines.push('');
  if (gaps.choices.length) lines.push(`- ${t(L, 'missedOptions')}: ${gaps.choices.join(', ')}`);
  if (gaps.concepts.length) lines.push(`- ${t(L, 'missedConcepts')}: ${gaps.concepts.join(', ')}`);

  return lines.join('\n');
}
