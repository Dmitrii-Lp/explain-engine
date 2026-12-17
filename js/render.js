// render.js — DOM layer: scenario picker, step flow, Mermaid rendering, export.
// The only module that touches document/window. Pure core lives in engine.js and i18n.js.
import {
  loadScenario,
  createSession,
  currentStep,
  advance,
  answerChoice,
  answerText,
  computeModel,
  computeGaps,
  applyReveal,
  assembleDiagrams,
  buildExportMarkdown,
} from './engine.js';
import { t, field } from './i18n.js';

export function mount(rootEl) {
  // ---- per-mount state ----
  let lang = 'en';
  let manifestStatus = 'loading'; // 'loading' | 'ready' | 'error'
  let manifest = [];              // [{ id, title:{en,ru}, file, order }]
  let scenario = null;
  let session = null;
  let revealedSteps = new Set();  // step ids whose reveal has already been applied (idempotence guard)
  let answered = new Set();       // step ids the user has answered (persist feedback across back/forward)
  let choiceSelections = {};      // stepId -> [optionId]
  let textAnswers = {};           // stepId -> raw string
  let renderSeq = 0;              // unique Mermaid render ids
  let mermaidInit = false;        // initialize mermaid at most once

  // ---- DOM helpers ----
  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
      else node.setAttribute(k, v);
    }
    const append = (c) => {
      if (c == null) return;
      if (Array.isArray(c)) { c.forEach(append); return; }
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    append(children);
    return node;
  };

  // ---- chrome: header + language toggle ----
  const header = el('header', { class: 'app-header' });
  const title = el('h1', { class: 'app-title' });
  const langBox = el('div', { class: 'lang-toggle', role: 'group', 'aria-label': 'Language' });
  const enBtn = el('button', { class: 'lang-btn', text: 'EN' });
  const ruBtn = el('button', { class: 'lang-btn', text: 'RU' });
  langBox.append(enBtn, ruBtn);
  header.append(title, langBox);
  const view = el('main', { class: 'app-main' });
  rootEl.replaceChildren(header, view);

  function syncLang() {
    document.documentElement.lang = lang;
    document.title = t(lang, 'appTitle');
    title.textContent = t(lang, 'appTitle');
    enBtn.classList.toggle('active', lang === 'en');
    ruBtn.classList.toggle('active', lang === 'ru');
    enBtn.setAttribute('aria-pressed', String(lang === 'en'));
    ruBtn.setAttribute('aria-pressed', String(lang === 'ru'));
  }
  enBtn.addEventListener('click', () => { if (lang !== 'en') { lang = 'en'; syncLang(); render(); } });
  ruBtn.addEventListener('click', () => { if (lang !== 'ru') { lang = 'ru'; syncLang(); render(); } });

  // ---- Mermaid ----
  function ensureMermaid() {
    const mm = window.mermaid;
    if (!mermaidInit && mm && typeof mm.initialize === 'function') {
      mm.initialize({ startOnLoad: false });
      mermaidInit = true;
    }
    return mm;
  }

  async function renderMermaidInto(container, code) {
    container.replaceChildren();
    const mm = ensureMermaid();
    if (!mm || typeof mm.render !== 'function') {
      showDiagramError(container, new Error('Mermaid is not available'));
      return;
    }
    try {
      const id = `dgm-${++renderSeq}`;
      const result = await mm.render(id, code);
      const svg = typeof result === 'string' ? result : result.svg;
      container.innerHTML = svg || '';
    } catch (err) {
      showDiagramError(container, err);
    }
  }

  function showDiagramError(container, err) {
    const box = el('div', { class: 'diagram-error' });
    box.append(el('p', { text: t(lang, 'diagramError') }));
    if (err && err.message) box.append(el('code', { text: err.message }));
    container.append(box);
  }

  // ---- reveal idempotence: apply each step's reveal at most once ----
  function maybeReveal(step) {
    if (!step || !step.reveal) return;
    if (revealedSteps.has(step.id)) return;
    applyReveal(session, step);
    revealedSteps.add(step.id);
  }

  // ---- soft feedback (hint + model view, no score, no blocking) ----
  function feedbackBox(step) {
    const box = el('div', { class: 'feedback' });
    if (step.hint) {
      const p = el('p', { class: 'feedback-hint' });
      p.append(el('strong', { text: `${t(lang, 'hint')}: ` }), document.createTextNode(field(step.hint, lang)));
      box.append(p);
    }
    if (step.model_answer) {
      const p = el('p', { class: 'feedback-model' });
      p.append(el('strong', { text: `${t(lang, 'modelSays')}: ` }), document.createTextNode(field(step.model_answer, lang)));
      box.append(p);
    }
    return box;
  }

  // ---- label lookup for choice option ids ----
  function choiceLabel(id) {
    for (const st of scenario.steps) {
      if (st.type !== 'choice' || !Array.isArray(st.options)) continue;
      const o = st.options.find((o) => o.id === id);
      if (o) return field(o.label, lang);
    }
    return id;
  }

  // ---- export ----
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function exportMarkdown() {
    const md = buildExportMarkdown(scenario, session, lang);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, `scenario-${scenario.id}-${lang}.md`);
  }

  function exportSvg() {
    const svgs = view.querySelectorAll('.diagram svg');
    if (svgs.length === 0) return;
    let i = 0;
    for (const svg of svgs) {
      const block = svg.closest('.diagram-block');
      const nameEl = block ? block.querySelector('.diagram-name') : null;
      const name = nameEl ? nameEl.textContent.trim().replace(/[^A-Za-z0-9_-]+/g, '-') : `diagram-${++i}`;
      const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
      downloadBlob(blob, `scenario-${scenario.id}-${name}-${lang}.svg`);
    }
  }

  // ---- views ----
  function renderPicker() {
    view.replaceChildren();
    view.append(el('h2', { class: 'picker-title', text: t(lang, 'chooseScenario') }));

    if (manifestStatus === 'loading') {
      view.append(el('p', { class: 'muted', text: t(lang, 'loading') }));
      return;
    }
    if (manifestStatus === 'error' || !Array.isArray(manifest) || manifest.length === 0) {
      view.append(el('div', { class: 'empty-state', text: t(lang, 'noScenarios') }));
      return;
    }

    const list = el('div', { class: 'scenario-list' });
    const sorted = [...manifest].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const item of sorted) {
      const card = el('button', { class: 'scenario-card' });
      card.append(el('span', { class: 'scenario-name', text: field(item.title, lang) }));
      card.addEventListener('click', () => loadScenarioFile(item));
      list.append(card);
    }
    view.append(list);
  }

  function renderScenarioLoadError(err) {
    view.replaceChildren();
    view.append(el('h2', { class: 'picker-title', text: t(lang, 'chooseScenario') }));
    const box = el('div', { class: 'error' });
    box.append(el('p', { text: t(lang, 'scenarioLoadError') }));
    if (err && err.message) box.append(el('code', { text: err.message }));
    view.append(box);
    view.append(el('button', { class: 'secondary', text: t(lang, 'back'), onclick: () => { manifestStatus = 'ready'; renderPicker(); } }));
  }

  function renderStep() {
    const step = currentStep(session);
    const total = scenario.steps.length;

    view.replaceChildren();
    view.append(el('div', { class: 'progress', text: `${t(lang, 'step')} ${session.stepIndex + 1} / ${total}` }));

    const liveWrap = el('div', { class: 'live-diagrams' });
    const card = el('div', { class: 'card step-card' });

    if (step.type === 'concept') {
      card.append(
        el('h2', { class: 'step-title', text: field(step.title, lang) }),
        el('p', { class: 'step-body', text: field(step.body, lang) }),
      );
      maybeReveal(step);
    } else if (step.type === 'choice') {
      card.append(el('h2', { class: 'step-title', text: field(step.question, lang) }));
      const opts = el('div', { class: 'options' });
      const prev = choiceSelections[step.id] || [];
      for (const o of step.options || []) {
        const label = el('label', { class: 'option' });
        const cb = el('input', { type: 'checkbox', value: o.id });
        if (prev.includes(o.id)) cb.checked = true;
        cb.addEventListener('change', () => {
          choiceSelections[step.id] = Array.from(opts.querySelectorAll('input:checked')).map((i) => i.value);
        });
        label.append(cb, el('span', { text: field(o.label, lang) }));
        opts.append(label);
      }
      card.append(opts);

      const feedback = el('div', { class: 'feedback-slot' });
      card.append(feedback);

      const btn = el('button', { class: 'primary', text: t(lang, 'answer') });
      btn.addEventListener('click', () => {
        const sel = choiceSelections[step.id] || [];
        answerChoice(session, step.id, sel);
        answered.add(step.id);
        maybeReveal(step);
        feedback.replaceChildren(feedbackBox(step));
        renderLiveDiagrams(liveWrap);
        btn.disabled = true;
      });
      card.append(btn);
      if (answered.has(step.id)) {
        feedback.replaceChildren(feedbackBox(step));
        btn.disabled = true;
      }
    } else { // text
      card.append(el('h2', { class: 'step-title', text: field(step.question, lang) }));
      const ta = el('textarea', { class: 'answer-text', placeholder: t(lang, 'typeAnswer') });
      if (textAnswers[step.id]) ta.value = textAnswers[step.id];
      ta.addEventListener('input', () => { textAnswers[step.id] = ta.value; });
      card.append(ta);

      const feedback = el('div', { class: 'feedback-slot' });
      card.append(feedback);

      const btn = el('button', { class: 'primary', text: t(lang, 'answer') });
      btn.addEventListener('click', () => {
        const text = ta.value;
        textAnswers[step.id] = text;
        answerText(session, step.id, text, lang);
        answered.add(step.id);
        maybeReveal(step);
        feedback.replaceChildren(feedbackBox(step));
        renderLiveDiagrams(liveWrap);
        btn.disabled = true;
      });
      card.append(btn);
      if (answered.has(step.id)) {
        feedback.replaceChildren(feedbackBox(step));
        btn.disabled = true;
      }
    }

    view.append(card);

    const nav = el('div', { class: 'nav' });
    const backBtn = el('button', { class: 'secondary', text: t(lang, 'back') });
    backBtn.addEventListener('click', () => { if (session.stepIndex > 0) { session.stepIndex -= 1; render(); } });
    nav.append(backBtn);

    const isLast = session.stepIndex >= total - 1;
    const nextBtn = el('button', { class: 'primary', text: isLast ? t(lang, 'finish') : t(lang, 'next') });
    nextBtn.addEventListener('click', () => { advance(session); render(); });
    nav.append(nextBtn);
    view.append(nav, liveWrap);
    renderLiveDiagrams(liveWrap);
  }

  function renderLiveDiagrams(container) {
    container.replaceChildren();
    const diagrams = scenario.diagrams || {};
    const revealedIds = Object.keys(diagrams).filter((id) => (session.revealed[id] || []).length > 0);
    if (revealedIds.length === 0) return;
    const section = el('section', { class: 'diagrams' });
    section.append(el('h3', { class: 'diagrams-title', text: t(lang, 'finalDiagram') }));
    for (const id of revealedIds) {
      const block = el('div', { class: 'diagram-block' });
      block.append(el('h4', { class: 'diagram-name', text: id }));
      const diagramContainer = el('div', { class: 'diagram' });
      block.append(diagramContainer);
      section.append(block);
      renderMermaidInto(diagramContainer, assembleDiagrams(scenario, session, lang)[id]);
    }
    container.append(section);
  }

  function renderSummary() {
    const model = computeModel(session);
    const gaps = computeGaps(session);

    view.replaceChildren();
    const card = el('div', { class: 'card summary' });
    card.append(el('h2', { class: 'summary-title', text: field(scenario.title, lang) }));
    if (scenario.intro) card.append(el('p', { class: 'summary-intro', text: field(scenario.intro, lang) }));

    // diagrams
    const diagrams = scenario.diagrams || {};
    const diagramIds = Object.keys(diagrams);
    if (diagramIds.length === 0) {
      card.append(el('div', { class: 'empty-state', text: t(lang, 'emptyDiagram') }));
    } else {
      card.append(el('h3', { class: 'diagrams-title', text: t(lang, 'finalDiagram') }));
      for (const id of diagramIds) {
        const block = el('div', { class: 'diagram-block' });
        block.append(el('h4', { class: 'diagram-name', text: id }));
        const frags = session.revealed[id] || [];
        if (frags.length === 0) {
          block.append(el('div', { class: 'empty-state', text: t(lang, 'emptyDiagram') }));
        } else {
          const container = el('div', { class: 'diagram' });
          block.append(container);
          renderMermaidInto(container, assembleDiagrams(scenario, session, lang)[id]);
        }
        card.append(block);
      }
    }

    // your model + gaps
    card.append(el('h3', { text: t(lang, 'yourModel') }));
    card.append(resultList([
      [t(lang, 'selectedChoices'), model.choices.map(choiceLabel)],
      [t(lang, 'namedConcepts'), model.concepts],
    ]));

    card.append(el('h3', { text: t(lang, 'gaps') }));
    card.append(resultList([
      [t(lang, 'missedOptions'), gaps.choices.map(choiceLabel)],
      [t(lang, 'missedConcepts'), gaps.concepts],
    ]));

    // export
    const exportRow = el('div', { class: 'export-row' });
    exportRow.append(
      el('button', { class: 'primary', text: t(lang, 'export'), onclick: exportMarkdown }),
      el('button', { class: 'secondary', text: t(lang, 'exportSvg'), onclick: exportSvg }),
    );
    card.append(exportRow);

    // restart
    card.append(el('button', { class: 'secondary', text: t(lang, 'restart'), onclick: restart }));

    view.append(card);
  }

  function resultList(rows) {
    const list = el('ul', { class: 'result-list' });
    for (const [label, ids] of rows) {
      if (!ids || ids.length === 0) continue;
      const li = el('li', { class: 'result-item' });
      li.append(el('strong', { text: `${label}: ` }), document.createTextNode(ids.join(', ')));
      list.append(li);
    }
    return list;
  }

  // ---- state transitions ----
  function startScenario(sc) {
    scenario = sc;
    session = createSession(sc);
    revealedSteps = new Set();
    answered = new Set();
    choiceSelections = {};
    textAnswers = {};
    render();
  }

  function restart() {
    scenario = null;
    session = null;
    revealedSteps = new Set();
    answered = new Set();
    choiceSelections = {};
    textAnswers = {};
    render();
  }

  async function loadScenarioFile(item) {
    try {
      const res = await fetch(item.file);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      startScenario(loadScenario(text));
    } catch (err) {
      renderScenarioLoadError(err);
    }
  }

  async function loadManifest() {
    manifestStatus = 'loading';
    renderPicker();
    try {
      const res = await fetch('scenarios/scenarios.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      manifest = Array.isArray(data) ? data : [];
      manifestStatus = 'ready';
    } catch (err) {
      manifest = [];
      manifestStatus = 'error';
    }
    renderPicker();
  }

  function render() {
    if (!scenario) { renderPicker(); return; }
    if (currentStep(session) === null) { renderSummary(); return; }
    renderStep();
  }

  // ---- boot ----
  syncLang();
  loadManifest();
}
