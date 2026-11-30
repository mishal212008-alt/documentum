export const editingTasks = {
  grammar: 'Исправить орфографию и пунктуацию',
  rephrase: 'Переформулировать',
  formal: 'Перевести в официально-деловой стиль',
  clarity: 'Сделать формулировку грамотнее',
  shorten: 'Сократить',
  expand: 'Расширить',
  structure: 'Улучшить структуру',
  deduplicate: 'Убрать повторения',
  strict: 'Сделать формулировку строже',
  polite: 'Сделать формулировку вежливее',
  variants: 'Предложить пять вариантов',
} as const

const { variants: _variants, ...singleTextTasks } = editingTasks
export const tasks = {
  ...singleTextTasks,
  requests: 'Сформулировать требования',
  review: 'Проверить полноту и противоречия',
  grounds: 'Предложить правовые основания для проверки',
  generate: 'Подготовить документ по описанию',
} as const
