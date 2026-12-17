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
