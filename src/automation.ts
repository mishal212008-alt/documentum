import { dateLabel, valueOf, type Template } from './catalog'
import { newDocument, type DocumentRecord, type Profile, type Layout } from './store'
import { structuralTemplates, type DocumentBlock } from './structure'
import { polishTypography } from './text-tools'

export const automaticKinds = {
  memo: 'Служебная записка',
  letter: 'Официальное письмо',
  order: 'Приказ',
  notice: 'Уведомление',
  participants: 'Список участников',
  application: 'Заявление',
} as const
export type AutomaticKind = keyof typeof automaticKinds
export const componentLabels = {
  basis: 'Основание',
  reason: 'Причина',
  goal: 'Цель',
  request: 'Просьба',
  task: 'Поручение',
  circumstances: 'Обстоятельства',
  deadline: 'Срок исполнения',
  conclusion: 'Заключение',
} as const
export type Component = keyof typeof componentLabels
export type EventCard = {
  name: string
  date: string
  time: string
  place: string
  organizers: string
  attendees: string
  goal: string
  resources: string
}
export const blankEvent: EventCard = {
  name: '',
  date: '',
  time: '',
  place: '',
  organizers: '',
  attendees: '',
  goal: '',
  resources: '',
}
export type AutoInput = {
  kind: AutomaticKind
  title: string
  topic?: string
  documentDate?: string
  documentNumber?: string
  recipient: string
  position: string
  person: string
  features: Partial<Record<Component, string>>
  variants: Partial<Record<Component, number>>
  event: EventCard
}
const components: Record<Component, [(value: string) => string, (value: string) => string]> = {
  basis: [
    (v) => `Основание для подготовки документа: ${v}`,
    (v) => `Документ подготовлен на следующем основании: ${v}`,
  ],
  reason: [
    (v) => `Причина обращения: ${v}`,
    (v) => `Обращение связано со следующими обстоятельствами: ${v}`,
  ],
  goal: [(v) => `Цель: ${v}`, (v) => `Настоящим документом обозначена следующая цель: ${v}`],
  request: [
    (v) => `Прошу выполнить следующее: ${v}`,
    (v) => `Прошу рассмотреть возможность выполнения следующих действий: ${v}`,
  ],
  task: [(v) => `Необходимо выполнить следующее: ${v}`, (v) => `К исполнению: ${v}`],
  circumstances: [
    (v) => `Дополнительные сведения: ${v}`,
    (v) => `Обстоятельства, которые необходимо учесть: ${v}`,
  ],
  deadline: [(v) => `Срок исполнения: ${v}`, (v) => `Для исполнения установлен следующий срок: ${v}`],
  conclusion: [(v) => `Заключение: ${v}`, (v) => `По изложенному вопросу: ${v}`],
}
const punctuate = (value: string) => (value && /[.!?…;»]$/.test(value) ? value : value ? value + '.' : '')
const clean = (value: string) => polishTypography(value.trim())
export const eventLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
export const batchKeys = ['ФИО', 'Должность', 'Организация', 'Адресат'] as const
export type BatchRow = Partial<Record<(typeof batchKeys)[number], string>>
export function parseRows(text: string): BatchRow[] {
  return eventLines(text).map((line) => {
    const columns = line.split(';').map((value) => value.trim())
    return Object.fromEntries(
      batchKeys.flatMap((key, index) => (columns[index] ? [[key, columns[index]]] : [])),
    )
  })
}
function substitute(value: string, row?: BatchRow) {
  return value.replace(
    /\{\{\s*(ФИО|Должность|Организация|Адресат)\s*\}\}/gu,
    (match, key: keyof BatchRow) => row?.[key] || match,
  )
}
export function formatComponent(id: Component, value: string, variant = 0) {
  return punctuate(components[id][variant === 1 ? 1 : 0](clean(value)))
}

function eventSentence(event: EventCard) {
  const extras = [
    event.date && `дата: ${dateLabel(event.date)}`,
    event.time && `время: ${event.time}`,
    event.place && `место проведения: ${event.place}`,
  ].filter(Boolean)
  if (!event.name.trim() && !extras.length) return ''
  return punctuate(
    [event.name.trim() && `Мероприятие «${event.name.trim()}»`, ...extras].filter(Boolean).join(', '),
  )
}
function templateFor(kind: AutomaticKind) {
  const id =
    kind === 'order' ? 'structured-order' : kind === 'letter' ? 'structured-letter' : 'structured-universal'
  return structuralTemplates.find((template) => template.id === id)!
}
function appendBlock(structure: DocumentBlock[], block: DocumentBlock) {
  const index = structure.findIndex((item) => item.kind === 'signature')
  structure.splice(index === -1 ? structure.length : index, 0, block)
}
export function buildAutomatic(
  input: AutoInput,
  profile?: Profile,
  row?: BatchRow,
  defaults?: { recipient?: string; organization?: string; layout?: Layout },
): { record: DocumentRecord; template: Template } {
  const template = templateFor(input.kind)
  const record = newDocument(template, profile)
  const title = clean(input.title) || automaticKinds[input.kind]
  const event = Object.fromEntries(
    Object.entries(input.event).map(([key, value]) => [key, substitute(clean(value), row)]),
  ) as EventCard
  const features = Object.fromEntries(
    Object.entries(input.features).map(([key, value]) => [key, substitute(clean(value ?? ''), row)]),
  ) as AutoInput['features']
  const source = [
    eventSentence(event),
    event.organizers.trim() && punctuate(`Ответственные: ${eventLines(event.organizers).join('; ')}`),
    ...(input.kind === 'participants'
      ? []
      : [event.attendees && punctuate(`Участники: ${eventLines(event.attendees).join('; ')}`)]),
    event.resources && punctuate(`Необходимые ресурсы: ${eventLines(event.resources).join('; ')}`),
  ].filter(Boolean)
  const value = (key: Component) => features[key]?.trim() || (key === 'goal' ? event.goal.trim() : '')
  const hasDirective = input.kind === 'order'
  const sentences = Object.keys(componentLabels).flatMap((id) => {
    const key = id as Component
    const text = value(key)
    if (!text || (hasDirective && (key === 'task' || key === 'request' || key === 'basis'))) return []
    return [formatComponent(key, text, input.variants[key])]
  })
  const profileSign = profile?.name?.trim().split(/\s+/)
  const signature = profileSign?.length
    ? [
        profileSign
          .slice(1)
          .map((word) => word[0] + '.')
          .join(' '),
        profileSign[0],
      ]
        .filter(Boolean)
        .join(' ')
    : ''
  const explicit =
    [input.position, input.person]
      .map((text) => substitute(clean(text), row))
      .filter(Boolean)
      .join('\n') || substitute(clean(input.recipient), row)
  const addressee =
    row?.Адресат ||
    (row && !input.recipient.includes('{{')
      ? [row.Должность, row.ФИО].filter(Boolean).join('\n')
      : explicit) ||
    explicit
  const actions = [value('task'), value('request')].flatMap(eventLines).map(punctuate)
  const values = {
    ...record.values,
    date: input.documentDate || record.values.date,
    number: clean(input.documentNumber ?? ''),
    to: addressee,
    organization: row?.Организация || profile?.organization || defaults?.organization || '',
    signRole: profile?.position ?? '',
    signName: signature,
    details: [...source, ...sentences].join('\n\n'),
    subject: substitute(clean(input.topic ?? ''), row) || (event.name ? `Мероприятие «${event.name}»` : ''),
    basis: value('basis'),
    directives: actions,
    eventParticipants: eventLines(event.attendees),
  }
  const structure = (template.structure ?? []).map((item) => {
    if (item.id === 'body' && input.kind === 'participants') return { ...item, enabled: !!values.details }
    if (item.id === 'body' && hasDirective)
      return { ...item, label: 'Сведения о мероприятии', enabled: !!values.details }
    if (item.id === 'recipient') return { ...item, enabled: !!addressee }
    if (item.id === 'sender') return { ...item, enabled: !!record.values.from }
    if (item.id === 'organization') return { ...item, enabled: !!values.organization }
    if (item.id === 'title' && input.kind === 'letter') return item
    if (item.kind === 'signature') return { ...item, enabled: input.kind !== 'participants' }
    if (
      item.enabled &&
      item.fields.length &&
      !item.fields.some((field) => valueOf(values, field.id)) &&
      !['directives', 'body', 'date'].includes(item.id)
    )
      return { ...item, enabled: false }
    return item
  })
  const organization = structure.find((item) => item.id === 'organization' && item.enabled)
  if (organization && !hasDirective && input.kind !== 'letter') {
    structure.splice(structure.indexOf(organization), 1)
    structure.unshift(organization)
  }
  if (hasDirective && values.details) {
    const body = structure.find((item) => item.id === 'body')!
    structure.splice(structure.indexOf(body), 1)
    structure.splice(
      structure.findIndex((item) => item.id === 'directives'),
      0,
      body,
    )
  }
  if (values.eventParticipants.length && input.kind === 'participants')
    appendBlock(structure, {
      id: 'event-participants',
      label: 'Участники',
      enabled: true,
      caption: true,
      fields: [{ id: 'eventParticipants', label: 'Участники', type: 'repeat' }],
    })
  return {
    template,
    record: {
      ...record,
      title: substitute(title, row),
      values,
      structure,
      layout: {
        ...record.layout,
        ...defaults?.layout,
        numbered: !!defaults?.layout?.numbered || values.eventParticipants.length >= 24,
      },
    },
  }
}
