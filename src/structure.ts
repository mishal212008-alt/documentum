import { dateLabel, valueOf, type Category, type Field, type Template, type Values } from './catalog'
import { escape, plainBlocks, readBlocks } from './rich'

export type DocumentBlock = {
  id: string
  label: string
  fields: Field[]
  enabled: boolean
  kind?: 'header' | 'recipient' | 'title' | 'date' | 'body' | 'signature' | 'approval'
  caption?: boolean
}
const field = (id: string, label: string, type: Field['type'] = 'text'): Field => ({ id, label, type })
const block = (
  id: string,
  label: string,
  fields: Field[],
  options: Partial<DocumentBlock> = {},
): DocumentBlock => ({ id, label, fields, enabled: true, ...options })
const heading = (id: string, label: string, type: Field['type'] = 'long', enabled = true) =>
  block(id, label, [field(id, label, type)], { caption: true, enabled })

const universal = [
  block('header', 'Шапка документа', [field('header', 'Текст шапки', 'long')], {
    kind: 'header',
    enabled: false,
  }),
  block('organization', 'Наименование организации', [field('organization', 'Наименование организации')], {
    kind: 'header',
    enabled: false,
  }),
  block('recipient', 'Адресат', [field('to', 'Кому', 'long')], { kind: 'recipient' }),
  block('sender', 'Отправитель', [field('from', 'От кого', 'long')], { kind: 'recipient' }),
  block('title', 'Название документа', [], { kind: 'title' }),
  block(
    'date',
    'Номер и дата',
    [field('date', 'Дата документа', 'date'), field('number', 'Номер документа')],
    { kind: 'date' },
  ),
  block('place', 'Место составления', [field('place', 'Место составления')], { enabled: false }),
  block('body', 'Основной текст', [field('details', 'Содержание документа', 'long')], { kind: 'body' }),
  block(
    'law',
    'Правовое обоснование',
    [
      field('law', 'Правовое обоснование', 'long'),
      field('source', 'Официальный источник'),
      field('verified', 'Дата проверки правовой ссылки', 'date'),
    ],
    { caption: true, enabled: false },
  ),
  heading('requests', 'Требования', 'repeat', false),
  heading('attachments', 'Приложения', 'repeat', false),
  block(
    'signature',
    'Подпись',
    [field('signRole', 'Должность подписанта'), field('signName', 'Инициалы и фамилия подписанта')],
    { kind: 'signature' },
  ),
  block('approval', 'Согласование', [field('approval', 'Реквизиты согласования', 'long')], {
    kind: 'approval',
    caption: true,
    enabled: false,
  }),
  block('ratification', 'Утверждение', [field('ratification', 'Реквизиты утверждения', 'long')], {
    kind: 'approval',
    caption: true,
    enabled: false,
  }),
]
export const structureFields = (blocks: DocumentBlock[]) => [
  ...new Map(blocks.flatMap((block) => block.fields).map((field) => [field.id, field])).values(),
]

function structural(
  id: string,
  name: string,
  title: string,
  category: Category,
  description: string,
  sequence: string[],
  extra: DocumentBlock[] = [],
): Template {
  const available = new Map([...universal, ...extra].map((item) => [item.id, item]))
  const structure = [...sequence, ...[...available.keys()].filter((key) => !sequence.includes(key))].map(
    (key) => ({ ...available.get(key)!, enabled: sequence.includes(key) }),
  )
  return {
    id,
    name,
    title,
    category,
    description,
    structure,
    fields: structureFields(structure),
  }
}
export const structuralTemplates = [
  structural(
    'structured-universal',
    'Универсальный документ',
    'Служебная записка',
    'Административные',
    'Выберите название и соберите документ из нужных блоков',
    ['recipient', 'sender', 'title', 'body', 'date', 'signature'],
  ),
  structural(
    'structured-order',
    'Организационно-распорядительный документ',
    'Приказ',
    'Административные',
    'Основание, распорядительная часть и контроль исполнения',
    ['organization', 'title', 'date', 'place', 'subject', 'basis', 'directives', 'control', 'signature'],
    [
      block('subject', 'Тема', [field('subject', 'Тема')], { kind: 'header' }),
      heading('basis', 'Основание'),
      heading('directives', 'Распорядительная часть', 'repeat'),
      heading('control', 'Контроль исполнения'),
    ],
  ),
  structural(
    'structured-minutes',
    'Протокол заседания',
    'Протокол заседания',
    'Студенческие',
    'Участники, повестка, выступления и решения',
    [
      'organization',
      'title',
      'date',
      'place',
      'officers',
      'agenda',
      'heard',
      'speeches',
      'decisions',
      'votes',
      'signature',
    ],
    [
      block(
        'officers',
        'Участники заседания',
        [
          field('chair', 'Председатель'),
          field('secretary', 'Секретарь'),
          field('people', 'Присутствовали', 'repeat'),
        ],
        { caption: true },
      ),
      heading('agenda', 'Повестка дня', 'repeat'),
      heading('heard', 'СЛУШАЛИ', 'repeat'),
      heading('speeches', 'Выступления', 'repeat'),
      heading('decisions', 'Решения', 'repeat'),
      heading('votes', 'Итоги голосования'),
      block('signature', 'Подписи', [], { kind: 'signature' }),
    ],
  ),
  structural(
    'structured-court',
    'Судебный процессуальный документ',
    'Исковое заявление',
    'Юридические',
    'Суд, стороны, обстоятельства, основания и требования',
    [
      'recipient',
      'parties',
      'title',
      'case',
      'facts',
      'law',
      'requests',
      'attachments',
      'date',
      'signature',
    ],
    [
      block('recipient', 'Адресат', [field('to', 'Наименование и адрес суда', 'long')], {
        kind: 'recipient',
      }),
      block(
        'parties',
        'Сведения о сторонах',
        [
          field('from', 'Заявитель / истец и его реквизиты', 'long'),
          field('respondent', 'Ответчик и его реквизиты', 'long'),
          field('thirdParties', 'Другие участники', 'long'),
        ],
        { caption: true },
      ),
      block(
        'case',
        'Реквизиты дела',
        [field('caseNumber', 'Номер дела'), field('claimAmount', 'Цена иска')],
        { caption: true },
      ),
      heading('facts', 'Обстоятельства'),
    ],
  ),
  structural(
    'structured-contract',
    'Договор',
    'Договор',
    'Юридические',
    'Стороны, предмет, обязательства, сроки и подписи',
    [
      'title',
      'date',
      'place',
      'parties',
      'subject',
      'duties',
      'payment',
      'term',
      'liability',
      'requisites',
      'signature',
    ],
    [
      heading('parties', 'Стороны', 'repeat'),
      heading('subject', 'Предмет договора'),
      heading('duties', 'Права и обязанности', 'repeat'),
      heading('payment', 'Цена и расчёты'),
      heading('term', 'Срок действия'),
      heading('liability', 'Ответственность'),
      heading('requisites', 'Реквизиты сторон', 'repeat'),
      block('signature', 'Подпись', [field('signers', 'Подписанты сторон', 'repeat')], {
        kind: 'signature',
      }),
    ],
  ),
  structural(
    'structured-act',
    'Акт',
    'Акт',
    'Административные',
    'Основание, состав комиссии, установленные факты и выводы',
    ['organization', 'title', 'date', 'place', 'basis', 'people', 'facts', 'findings', 'signature'],
    [
      heading('basis', 'Основание'),
      heading('people', 'Участники / комиссия', 'repeat'),
      heading('facts', 'Установленные факты'),
      heading('findings', 'Выводы'),
      block('signature', 'Подпись', [field('signers', 'Подписанты', 'repeat')], { kind: 'signature' }),
    ],
  ),
  structural(
    'structured-letter',
    'Официальное письмо',
    'Официальное письмо',
    'Деловые',
    'Реквизиты отправителя, адресат, тема, обращение и подпись',
    [
      'header',
      'organization',
      'recipient',
      'date',
      'reference',
      'subject',
      'greeting',
      'body',
      'attachments',
      'signature',
      'executor',
    ],
    [
      block('reference', 'Ссылка на входящее письмо', [field('reference', 'Ссылка на входящее письмо')]),
      block('subject', 'Тема письма', [field('subject', 'Тема письма')], { kind: 'header' }),
      block('executor', 'Исполнитель и контакты', [field('executor', 'Исполнитель и контакты')]),
      block('greeting', 'Обращение', [field('greeting', 'Обращение')], { kind: 'body' }),
    ],
  ),
]
export const documentTitles = [
  'Служебная записка',
  'Докладная записка',
  'Объяснительная записка',
  'Заявление',
  'Приказ',
  'Распоряжение',
  'Указ',
  'Ходатайство',
  'Жалоба',
  'Претензия',
  'Официальное письмо',
]
export const memoExamples = [
  {
    label: 'Об освобождении от занятий',
    text: 'Прошу освободить от занятий [дата, время] обучающихся [ФИО и группа] для участия в [мероприятие].\nМероприятие проводится в рамках [основание]. Ответственный за сопровождение — [ФИО, должность].',
  },
  {
    label: 'О согласовании мероприятия',
    text: 'Прошу согласовать проведение [название мероприятия] [дата] в [место].\nЦель мероприятия — [цель]. Планируемое число участников — [количество]. Ответственный за подготовку — [ФИО, должность].',
  },
  {
    label: 'О предоставлении оборудования',
    text: 'Прошу предоставить [оборудование и количество] для проведения [мероприятие] с [дата] по [дата].\nЗа получение и возврат оборудования отвечает [ФИО, должность].',
  },
]

export function renderStructure(structure: DocumentBlock[], title: string, values: Values) {
  const paragraph = (text: string, style = 'text-indent:0mm', bold = false) =>
    text
      .split('\n')
      .map(
        (line) =>
          `<p style="${style}">${line ? (bold ? `<strong>${escape(line)}</strong>` : escape(line)) : '<br>'}</p>`,
      )
      .join('')
  const out: string[] = []
  for (const item of structure.filter((item) => item.enabled)) {
    const entries = item.fields
      .map((field) => ({ field, value: valueOf(values, field.id) }))
      .filter((entry) => entry.value)
    if (item.kind === 'title') {
      if (title.trim())
        out.push(
          paragraph(title.trim().toLocaleUpperCase('ru-RU'), 'text-align:center;text-indent:0mm', true),
        )
      continue
    }
    if (item.kind === 'date') {
      const date = dateLabel(valueOf(values, 'date'))
      const number = valueOf(values, 'number')
      if (date || number) out.push(paragraph([date, number && `№ ${number}`].filter(Boolean).join('   ')))
      continue
    }
    if (item.kind === 'signature') {
      if (!item.fields.length) {
        out.push(
          paragraph(
            [
              `Председатель    ____________   ${valueOf(values, 'chair')}`,
              `Секретарь       ____________   ${valueOf(values, 'secretary')}`,
            ].join('\n'),
          ),
        )
        continue
      }
      const signers = valueOf(values, 'signers')
      const role = valueOf(values, 'signRole')
      const name = valueOf(values, 'signName')
      out.push(
        (role ? paragraph(role) : '') +
          paragraph(
            signers
              ? signers
                  .split('\n')
                  .map((signer) => `____________ / ${signer}`)
                  .join('\n')
              : `____________${name ? ' / ' + name : ''}`,
            'margin-left:80mm;text-indent:0mm',
          ),
      )
      continue
    }
    if (!entries.length) continue
    const style =
      item.kind === 'body'
        ? 'text-align:justify'
        : item.kind === 'recipient' || item.kind === 'approval'
          ? 'margin-left:80mm;text-indent:0mm'
          : item.kind === 'header'
            ? 'text-align:center;text-indent:0mm'
            : 'text-indent:0mm'
    let html = item.caption
      ? paragraph(
          item.id === 'directives' && title.toLocaleLowerCase('ru-RU') === 'приказ'
            ? 'ПРИКАЗЫВАЮ:'
            : item.label,
          style,
          true,
        )
      : ''
    for (const { field, value } of entries) {
      if (
        ['heard', 'speeches', 'decisions'].includes(field.id) &&
        value.split('\n').every((line) => /^\d+\./.test(line))
      )
        html += paragraph(value, style)
      else if (field.type === 'repeat')
        html +=
          '<ol>' +
          value
            .split('\n')
            .map((line) => `<li style="${style}">${escape(line)}</li>`)
            .join('') +
          '</ol>'
      else {
        const content = field.type === 'date' ? dateLabel(value) : value
        const label = item.fields.length > 1 && field.id !== 'law' ? `${field.label}: ` : ''
        html += paragraph(label + content, style)
      }
    }
    if (
      item.id === 'law' &&
      valueOf(values, 'law') &&
      (!valueOf(values, 'source') || !valueOf(values, 'verified'))
    )
      html += paragraph('Правовая ссылка не проверена.')
    out.push(html)
  }
  const rich = out.join('<p><br></p>')
  return { rich, body: plainBlocks(readBlocks('', rich)) }
}
