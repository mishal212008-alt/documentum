export function polishTypography(text: string) {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,;!?])/g, '$1')
    .replace(/([,;:])\1+/g, '$1')
    .replace(/([!?])\1+/g, '$1')
    .replace(/(?<![А-ЯЁа-яё])([А-ЯЁ])\.[ \t]*([А-ЯЁ])\.(?=[ \t]*[А-ЯЁа-яё]|[ \t]*$)/gu, '$1. $2.')
    .replace(
      /^(прошу|сообщаю|уведомляем|довожу до сведения)(?![А-ЯЁа-яё])/giu,
      (text) => text[0].toLocaleUpperCase('ru-RU') + text.slice(1),
    )
    .replace(/"([^"\n]+)"/g, '«$1»')
    .replace(/(^|\S) (?:--|–|-) (?=\S|$)/gm, '$1 — ')
    .replace(
      /(?<![\p{L}\d./-])(\d{1,2})\.(\d{1,2})\.(\d{4})(?![\p{L}\d./-])/gu,
      (match, day, month, year) => {
        const value = new Date(0)
        value.setUTCFullYear(+year, +month - 1, +day)
        return value.getUTCFullYear() === +year &&
          value.getUTCMonth() + 1 === +month &&
          value.getUTCDate() === +day
          ? `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`
          : match
      },
    )
}

export function formatDocument(fragment: HTMLElement, paragraphs: boolean, rewrite = polishTypography) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    node.textContent = rewrite(node.textContent ?? '')
  }
  if (!paragraphs) return
  let blank = false
  for (const child of Array.from(fragment.children)) {
    const empty =
      child.matches('p,div') && !child.textContent?.trim() && !child.querySelector('table,hr,ol,ul')
    if (empty && blank) child.remove()
    blank = empty
  }
}

export const phraseCategories = [
  'Просьба',
  'Согласование',
  'Информирование',
  'Обоснование',
  'Поручение',
  'Уведомление',
  'Объяснение',
  'Благодарность',
  'Отчётность',
  'Заключение',
] as const
export type PhraseCategory = (typeof phraseCategories)[number]
export type Phrase = { id: string; category: PhraseCategory; text: string }
export type PhraseLibrary = { custom: Phrase[]; favorites: string[] }
export const emptyPhraseLibrary: PhraseLibrary = { custom: [], favorites: [] }

const examples = [
  [
    'Прошу рассмотреть возможность [действие] и сообщить о принятом решении.',
    'Прошу предоставить [сведения] до [дата] для [цель].',
    'Просим направить ответ по адресу [адрес] до [дата].',
  ],
  [
    'Направляю [документ] на согласование.',
    'Прошу согласовать [действие] на условиях, изложенных в приложении.',
    'Просим представить замечания к проекту до [дата].',
  ],
  [
    'Сообщаем, что [событие] запланировано на [дата].',
    'В ответ на ваше письмо от [дата] № [номер] сообщаем следующее.',
    'Направляем сведения о [предмет] по состоянию на [дата].',
  ],
  [
    'Необходимость [действие] обусловлена [причина].',
    'Предлагаемое решение позволит [ожидаемый результат].',
    'В связи с [обстоятельства] предлагаю рассмотреть [предложение].',
  ],
  [
    'Поручить [исполнитель] подготовить [результат] к [дата].',
    'Представить [материалы] в [подразделение] не позднее [дата].',
    'Контроль исполнения возложить на [должность, ФИО].',
  ],
  [
    'Уведомляем об изменении [условие] с [дата].',
    'Просим учесть, что срок [действие] установлен до [дата].',
    'О принятом решении сообщим дополнительно по [канал связи].',
  ],
  [
    'По обстоятельствам, изложенным в [документ], поясняю следующее.',
    'Указанное обстоятельство возникло в связи с [причина].',
    'Подтверждающие документы перечислены в приложении.',
  ],
  [
    'Благодарим за содействие в подготовке [мероприятие].',
    'Выражаем признательность за предоставленные материалы.',
    'Благодарим за оперативное рассмотрение обращения.',
  ],
  [
    'За период с [дата] по [дата] выполнены следующие работы.',
    'По состоянию на [дата] исполнены [пункты]; в работе остаются [пункты].',
    'Сведения о результатах представлены в приложении.',
  ],
  [
    'По результатам рассмотрения предлагаю [действие].',
    'С учётом изложенного просим принять решение по [вопрос].',
    'Приложенные материалы направлены для рассмотрения.',
  ],
]
export const standardPhrases: Phrase[] = examples.flatMap((entries, index) =>
  entries.map((text, offset) => ({
    id: `standard-${index}-${offset}`,
    category: phraseCategories[index],
    text,
  })),
)
