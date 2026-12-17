// i18n.js — bilingual (en/ru) UI strings and localized field resolver.
// Pure module: no DOM, no side effects.

export const UI_STRINGS = {
  en: {
    appTitle: 'Explain Engine',
    chooseScenario: 'Choose a scenario',
    start: 'Start',
    next: 'Next',
    back: 'Back',
    restart: 'Restart',
    yourModel: 'Your model',
    gaps: 'Gaps',
    finalDiagram: 'Final diagram',
    hint: 'Hint',
    modelSays: 'Model view',
    missedOptions: 'Missed',
    missedConcepts: 'Not named',
    selectedChoices: 'Selected',
    namedConcepts: 'Named',
    methodology: 'Methodology',
    yourResult: 'Your result',
    language: 'Language',
    emptyDiagram: 'No diagram',
  },
  ru: {
    appTitle: 'Движок объяснений',
    chooseScenario: 'Выберите сценарий',
    start: 'Начать',
    next: 'Далее',
    back: 'Назад',
    restart: 'Начать заново',
    yourModel: 'Ваша модель',
    gaps: 'Пробелы',
    finalDiagram: 'Итоговая диаграмма',
    hint: 'Подсказка',
    modelSays: 'Взгляд модели',
    missedOptions: 'Не отмечено',
    missedConcepts: 'Не названо',
    selectedChoices: 'Выбрано',
    namedConcepts: 'Названо',
    methodology: 'Методология',
    yourResult: 'Ваш результат',
    language: 'Язык',
    emptyDiagram: 'Диаграмма пуста',
  },
};

export function t(lang, key) {
  const table = UI_STRINGS[lang] ?? UI_STRINGS.en;
  return table[key] ?? UI_STRINGS.en[key] ?? key;
}

export function field(value, lang) {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  return value[lang] ?? value.en ?? '';
}
