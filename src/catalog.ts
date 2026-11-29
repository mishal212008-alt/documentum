import type { DocumentBlock } from './structure'
import type { Layout } from './store'

export const categories = ['Административные', 'Юридические', 'Деловые', 'Студенческие', 'Личные'] as const
export type Category = (typeof categories)[number]
export type Values = Record<string, string | string[]>
export type Field = {
  id: string
  label: string
  type?: 'text' | 'long' | 'date' | 'repeat'
  required?: boolean
  advanced?: boolean
}
export const templateIcons = [
  'Документ',
  'Весы',
  'Организация',
  'Портфель',
  'Образование',
  'Профиль',
] as const
export type TemplateIcon = (typeof templateIcons)[number]
export type Template = {
  icon?: TemplateIcon
  archived?: boolean
  id: string
  name: string
  category: Category
  description: string
  fields: Field[]
  project?: boolean
  pattern?: string
  sourceDocx?: string
  title?: string
  structure?: DocumentBlock[]
  initialValues?: Values
  initialRich?: string
  legacyTemplateId?: string
  layout?: Layout
}
const field = (
  id: string,
  label: string,
  type?: Field['type'],
  required = false,
  advanced = false,
): Field => ({ id, label, type, required, advanced })
const to = field('to', 'Адресат')
const from = field('from', 'Отправитель')
const subject = field('subject', 'Тема документа')
const details = field('details', 'Фактические обстоятельства', 'long', true)
const text = field('details', 'Текст документа', 'long', true)
const basis = field('basis', 'Основание', 'long')
const requirements = field('requests', 'Требования', 'repeat', true)
const event = field('event', 'Название мероприятия', undefined, true)
const attendees = field('people', 'Участники', 'repeat', true)
const meeting = [
  field('place', 'Место проведения'),
  field('chair', 'Председатель'),
  field('secretary', 'Секретарь'),
  attendees,
  field('agenda', 'Повестка', 'repeat', true),
  field('discussion', 'Обсуждение', 'long'),
  field('decisions', 'Решения', 'repeat', true),
]
const legal = [
  to,
  from,
  details,
  field('law', 'Правовое обоснование', 'long'),
  field('source', 'Официальный источник', undefined, false, true),
  field('verified', 'Дата проверки правовой ссылки', 'date', false, true),
  requirements,
  field('calculation', 'Расчёт денежных требований', 'long', false, true),
]
const claim = [
  to,
  from,
  field('purchase', 'Дата покупки или заключения договора', 'date'),
  field('price', 'Стоимость товара или услуги, ₽'),
  ...legal.slice(2),
  field('deadline', 'Срок исполнения требований'),
]
const courtFields = [
  field('to', 'Суд'),
  field('from', 'Заявитель'),
  field('respondent', 'Другая сторона'),
  field('case', 'Номер дела'),
  ...legal.slice(2),
]
const ruling = field('decision', 'Обжалуемый судебный акт', 'long', true)
const lawsuit = [
  field('to', 'Суд'),
  field('from', 'Истец'),
  field('respondent', 'Ответчик'),
  field('thirdParty', 'Третьи лица', 'repeat', false, true),
  field('price', 'Цена иска, ₽'),
  field('pretrial', 'Досудебное урегулирование', 'long'),
  ...legal.slice(2),
]
const response = [to, from, subject, text]
const eventPlan = [
  event,
  field('place', 'Место'),
  field('purpose', 'Цель', 'long'),
  field('steps', 'Мероприятия и сроки', 'repeat', true),
  field('people', 'Ответственные', 'repeat'),
]
const agreement = [
  field('parties', 'Стороны', 'repeat', true),
  field('subject', 'Предмет договора', undefined, true),
  field('conditions', 'Условия и обязательства', 'repeat', true),
  field('term', 'Срок действия'),
  field('payment', 'Цена и порядок оплаты', 'long'),
  field('liability', 'Ответственность', 'long', false, true),
]
const common = [
  field('date', 'Дата', 'date'),
  field('number', 'Номер', undefined, false, true),
  field('organization', 'Организация', undefined, false, true),
  field('address', 'Адрес', undefined, false, true),
  field('contact', 'Контакты', undefined, false, true),
  field('extra', 'Дополнительные реквизиты', undefined, false, true),
  field('attachments', 'Приложения', 'repeat', false, true),
  field('signers', 'Подписанты', 'repeat', false, true),
]
type Entry = [string, string, string, Field[], boolean?]
const entries: Entry[][] = [
  [
    [
      'memo',
      'Служебная записка',
      'Внутреннее обращение по рабочему вопросу',
      [to, from, subject, details, field('proposal', 'Предложение', 'long')],
    ],
    [
      'report-memo',
      'Докладная записка',
      'Доклад руководству о ситуации',
      [to, from, subject, details, field('proposal', 'Предлагаемые меры', 'long')],
    ],
    [
      'explanation',
      'Объяснительная записка',
      'Письменное объяснение обстоятельств',
      [to, from, details, field('reason', 'Причины', 'long')],
    ],
    [
      'order',
      'Приказ',
      'Управленческое поручение',
      [subject, basis, field('decisions', 'Поручения, ответственные и сроки', 'repeat', true)],
      true,
    ],
    [
      'directive',
      'Распоряжение',
      'Поручения по текущим вопросам',
      [subject, basis, field('decisions', 'Поручения, ответственные и сроки', 'repeat', true)],
      true,
    ],
    ['minutes', 'Протокол заседания', 'Повестка, обсуждение и решения', meeting, true],
    [
      'extract',
      'Выписка из протокола',
      'Выписка по отдельному вопросу',
      [
        field('reference', 'Реквизиты протокола'),
        field('agenda', 'Вопрос повестки'),
        field('decisions', 'Решения', 'repeat', true),
      ],
      true,
    ],
    [
      'act',
      'Акт',
      'Фиксация фактов и результатов',
      [
        field('place', 'Место'),
        field('people', 'Члены комиссии', 'repeat'),
        details,
        field('result', 'Выводы', 'long'),
      ],
      true,
    ],
    ['certificate', 'Справка', 'Подтверждение сведений', [to, subject, text], true],
    ['petition', 'Ходатайство', 'Мотивированная просьба', [to, from, basis, requirements]],
    ['application', 'Заявление', 'Официальная просьба или сообщение', [to, from, requirements, basis]],
    ['official-letter', 'Официальное письмо', 'Письмо на имя организации или должностного лица', response],
    [
      'notice',
      'Уведомление',
      'Сообщение адресату о факте или событии',
      [to, from, details, field('deadline', 'Срок')],
    ],
    [
      'report',
      'Отчёт',
      'Итоги работы за период',
      [to, from, field('period', 'Отчётный период'), field('result', 'Результаты', 'long', true)],
    ],
    [
      'work-plan',
      'План работы',
      'Задачи, сроки и ответственные',
      [field('period', 'Период'), ...eventPlan.slice(2)],
    ],
    ['event-plan', 'План мероприятия', 'Программа и подготовка мероприятия', eventPlan],
    [
      'regulation',
      'Положение',
      'Правила и порядок работы',
      [subject, field('conditions', 'Разделы положения', 'repeat', true)],
      true,
    ],
    [
      'decision',
      'Решение коллегиального органа',
      'Оформление принятого решения',
      [subject, basis, field('decisions', 'Принятые решения', 'repeat', true)],
      true,
    ],
  ],
  [
    ['claim', 'Досудебная претензия', 'Факты, требования и срок исполнения', claim],
    [
      'claim-calculation',
      'Расчёт денежных требований',
      'Состав и обоснование заявленной суммы',
      [
        field('price', 'Основная сумма, ₽'),
        field('calculation', 'Расчёт денежных требований', 'long', true),
      ],
    ],
    [
      'seller-claim',
      'Претензия продавцу',
      'Обращение по покупке товара',
      [...claim, field('item', 'Товар и реквизиты чека')],
    ],
    [
      'refund',
      'Требование о возврате денежных средств',
      'Возврат оплаты и расчёт суммы',
      [...claim, field('refundInfo', 'Сумма и способ возврата')],
    ],
    [
      'defects',
      'Требование об устранении недостатков товара',
      'Описание недостатков и требований',
      [...claim, field('defects', 'Недостатки товара', 'repeat')],
    ],
    [
      'performance',
      'Требование об исполнении обязательств',
      'Описание нарушенного обязательства',
      [
        to,
        from,
        field('reference', 'Реквизиты договора'),
        field('obligation', 'Нарушенное обязательство', 'long'),
        ...legal.slice(2),
        field('deadline', 'Срок исполнения'),
      ],
    ],
    [
      'consumer-complaint',
      'Жалоба в Роспотребнадзор',
      'Обращение по защите прав потребителя',
      [
        ...claim,
        field('seller', 'Данные продавца'),
        field('contacted', 'Предыдущие обращения к продавцу', 'long'),
      ],
    ],
    [
      'prosecutor',
      'Жалоба в прокуратуру',
      'Факты нарушения и просьба о проверке',
      [
        ...legal,
        field('agency', 'Организация или должностное лицо'),
        field('previous', 'Предыдущие обращения', 'long'),
      ],
    ],
    ['agency-complaint', 'Жалоба в государственный орган', 'Обстоятельства, основания и требования', legal],
    [
      'police',
      'Заявление в полицию',
      'Описание события и сведения о свидетелях',
      [...legal, field('people', 'Свидетели', 'repeat')],
    ],
    ['authority', 'Обращение в органы власти', 'Предложение, заявление или жалоба', legal],
    [
      'officer-complaint',
      'Жалоба на действия или бездействие должностного лица',
      'Описание действия или бездействия',
      [...legal, field('officer', 'Должностное лицо')],
    ],
    ['lawsuit', 'Исковое заявление', 'Стороны, обстоятельства и исковые требования', lawsuit, true],
    [
      'objection',
      'Возражение на исковое заявление',
      'Позиция по исковым требованиям',
      [...courtFields, field('listedClaims', 'Оспариваемые требования', 'repeat')],
      true,
    ],
    [
      'court-response',
      'Отзыв на исковое заявление',
      'Письменная позиция участника дела',
      [...courtFields, field('position', 'Позиция по доводам иска', 'long')],
      true,
    ],
    [
      'court-motion',
      'Ходатайство в суд',
      'Обоснование процессуальной просьбы',
      [...courtFields, field('motion', 'Предмет ходатайства')],
      true,
    ],
    [
      'appeal',
      'Апелляционная жалоба',
      'Реквизиты решения и основания обжалования',
      [...courtFields, ruling, field('initialCourt', 'Суд первой инстанции')],
      true,
    ],
    [
      'cassation',
      'Кассационная жалоба',
      'Судебные акты и доводы жалобы',
      [
        ...courtFields,
        { ...ruling, label: 'Обжалуемые судебные акты', type: 'repeat' },
        field('previous', 'Результаты предыдущего обжалования', 'long'),
      ],
      true,
    ],
    [
      'administrative-appeal',
      'Жалоба на постановление по делу об административном правонарушении',
      'Реквизиты постановления и основания',
      [...legal, field('decision', 'Обжалуемое постановление')],
      true,
    ],
    [
      'power',
      'Доверенность',
      'Доверитель, представитель и полномочия',
      [
        field('from', 'Доверитель'),
        field('to', 'Представитель'),
        field('powers', 'Полномочия', 'repeat', true),
        field('term', 'Срок действия'),
      ],
      true,
    ],
    [
      'receipt',
      'Расписка',
      'Подтверждение получения денег или имущества',
      [
        field('from', 'Получатель'),
        field('to', 'Передающая сторона'),
        field('details', 'Сумма или имущество', 'long', true),
        field('term', 'Условия возврата'),
      ],
      true,
    ],
    ['agreement', 'Соглашение', 'Условия между сторонами', agreement, true],
    ['contract', 'Договор', 'Предмет и обязательства сторон', agreement, true],
    [
      'addendum',
      'Дополнительное соглашение',
      'Изменения к действующему договору',
      [field('reference', 'Реквизиты договора'), ...agreement],
      true,
    ],
    [
      'termination',
      'Уведомление о расторжении договора',
      'Реквизиты договора, основания и дата прекращения',
      [
        to,
        from,
        field('reference', 'Реквизиты договора'),
        basis,
        field('term', 'Дата прекращения', 'date'),
      ],
    ],
    [
      'transfer',
      'Акт приёма-передачи',
      'Передаваемые предметы и замечания',
      [
        field('parties', 'Стороны', 'repeat', true),
        field('items', 'Передаваемые предметы', 'repeat', true),
        field('notes', 'Замечания', 'long'),
      ],
      true,
    ],
    [
      'legal-opinion',
      'Юридическое заключение',
      'Анализ правового вопроса',
      [
        subject,
        details,
        field('law', 'Правовые основания', 'long'),
        field('result', 'Выводы', 'long', true),
      ],
    ],
    ['legal-request', 'Правовой запрос', 'Запрос сведений или разъяснений', legal],
  ],
  [
    [
      'offer',
      'Коммерческое предложение',
      'Условия сотрудничества для клиента',
      [
        to,
        from,
        subject,
        field('details', 'Предложение', 'long', true),
        field('price', 'Цена и условия'),
        field('term', 'Срок действия'),
      ],
    ],
    ['business-letter', 'Деловое письмо', 'Универсальное письмо для деловой переписки', response],
    [
      'guarantee',
      'Гарантийное письмо',
      'Письменное подтверждение обязательства',
      [to, from, field('details', 'Обязательство', 'long', true), field('deadline', 'Срок исполнения')],
      true,
    ],
    [
      'cover',
      'Сопроводительное письмо',
      'Перечень направляемых материалов',
      [to, from, subject, text, field('attachments', 'Направляемые материалы', 'repeat', true)],
    ],
    [
      'inquiry',
      'Письмо-запрос',
      'Запрос сведений у контрагента',
      [to, from, subject, field('requests', 'Запрашиваемые сведения', 'repeat', true)],
    ],
    [
      'reply',
      'Письмо-ответ',
      'Ответ на входящее письмо',
      [field('reference', 'Реквизиты входящего письма'), ...response],
    ],
    [
      'thanks',
      'Благодарственное письмо',
      'Выражение признательности',
      [to, from, field('details', 'За что выражается благодарность', 'long', true)],
    ],
    [
      'invite',
      'Письмо-приглашение',
      'Приглашение на мероприятие',
      [to, from, event, field('place', 'Место и время'), text],
    ],
    ['information', 'Информационное письмо', 'Сообщение сведений партнёрам', response],
    [
      'partner-notice',
      'Уведомление контрагенту',
      'Уведомление по деловым отношениям',
      [to, from, field('reference', 'Реквизиты договора'), text],
    ],
    [
      'partner-claim',
      'Претензия контрагенту',
      'Требования по договору',
      [field('reference', 'Реквизиты договора'), ...legal],
    ],
  ],
  [
    [
      'council-agenda',
      'Повестка заседания студенческого совета',
      'Вопросы для рассмотрения',
      [field('place', 'Место'), field('agenda', 'Повестка', 'repeat', true)],
    ],
    [
      'student-minutes',
      'Протокол заседания студенческого совета',
      'Повестка, обсуждение и голосование',
      [...meeting, field('vote', 'Итоги голосования', 'long')],
      true,
    ],
    [
      'student-decision',
      'Решение студенческого совета',
      'Решение по вопросу заседания',
      [subject, basis, field('decisions', 'Решения', 'repeat', true)],
      true,
    ],
    [
      'event-memo',
      'Служебная записка о проведении мероприятия',
      'Обоснование проведения мероприятия',
      [to, from, ...eventPlan],
    ],
    [
      'event-order',
      'Проект приказа о проведении мероприятия',
      'Поручения организаторам',
      [event, basis, field('decisions', 'Поручения и сроки', 'repeat', true)],
      true,
    ],
    ['participants', 'Список участников', 'Именной список участников', [event, attendees]],
    [
      'organizers',
      'Список ответственных лиц',
      'Ответственные и зоны ответственности',
      [event, field('people', 'Ответственные и обязанности', 'repeat', true)],
    ],
    [
      'events',
      'План мероприятий',
      'График мероприятий',
      [field('period', 'Период'), ...eventPlan.slice(2)],
    ],
    [
      'event-report',
      'Отчёт о мероприятии',
      'Результаты и выводы',
      [event, field('result', 'Результаты', 'long', true), field('notes', 'Выводы', 'long')],
    ],
    [
      'reward',
      'Ходатайство о поощрении',
      'Обоснование поощрения',
      [to, from, field('people', 'Кандидаты', 'repeat', true), basis],
    ],
    [
      'award',
      'Представление к награждению',
      'Достижения кандидата',
      [to, field('person', 'Кандидат'), field('details', 'Достижения', 'long', true)],
      true,
    ],
    [
      'event-rules',
      'Положение о мероприятии',
      'Цели, участники и порядок проведения',
      [event, field('conditions', 'Разделы положения', 'repeat', true)],
      true,
    ],
    [
      'scenario',
      'Сценарий мероприятия',
      'Последовательность действий и реплики',
      [event, field('steps', 'Этапы, время и реплики', 'repeat', true)],
    ],
  ],
  [
    [
      'personal-application',
      'Заявление в организацию',
      'Заявление от физического лица',
      [to, from, requirements, basis],
    ],
    ['personal-appeal', 'Обращение', 'Обращение в свободной форме', response],
    ['personal-explanation', 'Объяснительная', 'Пояснение от физического лица', [to, from, details]],
    ['personal-receipt', 'Расписка', 'Подтверждение получения имущества', [from, to, text], true],
    [
      'consent',
      'Согласие',
      'Предмет и условия согласия',
      [from, to, field('details', 'Предмет согласия', 'long', true), field('term', 'Срок действия')],
      true,
    ],
    [
      'info-request',
      'Запрос информации',
      'Перечень запрашиваемых сведений',
      [to, from, field('requests', 'Запрашиваемые сведения', 'repeat', true)],
    ],
    ['free', 'Документ произвольной формы', 'Пустой лист для собственных документов', [to, from, text]],
  ],
]

export const templates: Template[] = entries.flatMap((group, index) =>
  group.map(([id, name, description, fields, project]) => ({
    id,
    name,
    description,
    category: categories[index],
    fields: [...fields, ...common.filter((item) => !fields.some((existing) => existing.id === item.id))],
    project: project ?? (fields.some((field) => field.id === 'from') && id !== 'free'),
  })),
)

export const valueOf = (values: Values, id: string) => {
  const value = values[id]
  return Array.isArray(value)
    ? value.filter((item) => item.trim()).join('\n')
    : typeof value === 'string'
      ? value.trim()
      : ''
}
export const dateLabel = (date: string) => (date ? date.split('-').reverse().join('.') : '')
export function generate(template: Template, values: Values, title: string) {
  if (template.pattern !== undefined) {
    const conditional = template.pattern.replace(
      /{{#([^{}]+)}}([\s\S]*?){{\/\1}}/g,
      (_, key: string, block: string) => {
        const value = values[key.trim()]
        if (Array.isArray(value))
          return value
            .filter((item) => item.trim())
            .map((item) => block.replace(/{{\.}}/g, item))
            .join('')
        return valueOf(values, key.trim()) ? block : ''
      },
    )
    const body = conditional.replace(/{{\s*([^{}]+)\s*}}/g, (_, id: string) => valueOf(values, id.trim()))
    return template.project && !body.trimStart().startsWith('ПРОЕКТ') ? 'ПРОЕКТ\n\n' + body : body
  }
  const content = [template.project && 'ПРОЕКТ']
  for (const id of ['to', 'from', 'organization', 'address', 'contact', 'extra']) {
    const value = valueOf(values, id)
    if (value) content.push(`${template.fields.find((item) => item.id === id)?.label || id}: ${value}`)
  }
  content.push('', title)
  const date = dateLabel(valueOf(values, 'date'))
  const number = valueOf(values, 'number')
  if (date || number) content.push([date, number && `№ ${number}`].filter(Boolean).join('   '))
  const metadata = [
    'to',
    'from',
    'organization',
    'address',
    'contact',
    'extra',
    'date',
    'number',
    'source',
    'verified',
    'signers',
  ]
  for (const item of template.fields.filter((item) => !metadata.includes(item.id))) {
    const value = valueOf(values, item.id)
    if (!value) continue
    const heading =
      item.id === 'details' && template.category === 'Юридические'
        ? 'Фактические обстоятельства'
        : item.id === 'requests' && template.category === 'Юридические'
          ? 'Требования заявителя'
          : item.label
    const body =
      item.type === 'repeat'
        ? value
            .split('\n')
            .map((line, index) => `${index + 1}. ${line}`)
            .join('\n')
        : item.type === 'date'
          ? dateLabel(value)
          : value
    content.push(
      '',
      item.id === 'details' && item.label === 'Текст документа' ? body : `${heading}\n${body}`,
    )
    if (item.id === 'law') {
      const source = valueOf(values, 'source')
      const verified = dateLabel(valueOf(values, 'verified'))
      content.push(
        source ? `Источник: ${source}` : 'Источник не указан',
        verified && source
          ? `Дата проверки, указанная пользователем: ${verified}`
          : 'Правовая ссылка не проверена',
      )
    }
  }
  const signers = valueOf(values, 'signers') || valueOf(values, 'from')
  if (signers) content.push('', ...signers.split('\n').map((signer) => `________________    ${signer}`))
  return content
    .filter((line) => line !== false)
    .join('\n')
    .trim()
}

export const defaultFavoriteIds = ['memo', 'claim', 'business-letter']
