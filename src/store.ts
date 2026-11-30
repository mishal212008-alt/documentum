import type { EventCard } from './automation'
import { phraseCategories, type PhraseLibrary } from './text-tools'
import type { DocumentBlock } from './structure'
import Dexie, { type EntityTable } from 'dexie'
import { vaultMiddleware, type VaultConfig } from './vault'
import { categories, type Category, type Template, type Values } from './catalog'

export const statuses = [
  'Черновик',
  'На согласовании',
  'Готов',
  'Подписан',
  'Отправлен',
  'Исполнен',
  'Архивный',
] as const
export type Status = (typeof statuses)[number]
export type Layout = {
  font: 'serif' | 'sans'
  size: number
  line: number
  margin: number
  indent: number
  numbered: boolean
  margins?: { top: number; right: number; bottom: number; left: number }
  header?: string
  footer?: string
  logo?: string
}
export const defaultLayout: Layout = {
  font: 'serif',
  size: 12,
  line: 1.45,
  margin: 22,
  indent: 0,
  numbered: false,
}
export type DocumentRecord = {
  id: string
  templateId: string
  title: string
  category: Category
  values: Values
  body: string
  rich?: string
  structure?: DocumentBlock[]
  edited: boolean
  created: number
  updated: number
  status: Status
  layout: Layout
  favorite?: boolean
  deleted?: boolean
  folder?: string
  color?: string
  deadlines?: Record<string, string>
  history?: { timestamp: number; body: string; title: string; rich?: string }[]
  bundle?: string
}
export type Profile = {
  id: string
  name: string
  role: string
  position: string
  organization: string
  address: string
  phone: string
  email: string
  extra: string
}
export type Settings = {
  id: 'app'
  theme: 'system' | 'light' | 'dark'
  favorites: string[]
  profileId?: string
  order?: string[]
  folders?: string[]
  phrases?: PhraseLibrary
  eventCard?: EventCard
  autoDefaults?: { recipient?: string; organization?: string; layout?: Layout }
}
export type Contact = {
  id: string
  name: string
  type: string
  organization: string
  address: string
  details: string
  favorite?: boolean
}
export type Law = {
  id: string
  title: string
  category: string
  text: string
  source: string
  checked: string
  note: string
  favorite?: boolean
}
export const protectedTables = [
  'documents',
  'profiles',
  'settings',
  'custom',
  'contacts',
  'laws',
  'counters',
] as const
type Counter = { id: string; count: number }
export const db = new Dexie('documentum') as Dexie & {
  documents: EntityTable<DocumentRecord, 'id'>
  profiles: EntityTable<Profile, 'id'>
  settings: EntityTable<Settings, 'id'>
  custom: EntityTable<Template, 'id'>
  contacts: EntityTable<Contact, 'id'>
  laws: EntityTable<Law, 'id'>
  counters: EntityTable<Counter, 'id'>
  vault: EntityTable<VaultConfig, 'id'>
}
db.version(1).stores({
  documents: 'id,updated',
  profiles: 'id',
  settings: 'id',
  custom: 'id',
  contacts: 'id',
  laws: 'id',
  counters: 'id',
})
db.version(2).stores({ documents: 'id', vault: 'id' })
db.use(vaultMiddleware(protectedTables))

export const pageMargins = (layout: Layout) =>
  layout.margins ?? { top: layout.margin, right: layout.margin, bottom: layout.margin, left: layout.margin }
export const today = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
export function newDocument(template: Template, profile?: Profile): DocumentRecord {
  const now = Date.now()
  const values: Values = { date: today() }
  if (profile) {
    values.from = [profile.position, profile.name].filter(Boolean).join(' ')
    values.organization = profile.organization
    values.address = profile.address
    values.contact = [profile.phone, profile.email].filter(Boolean).join(', ')
    values.extra = profile.extra
    for (const [field, value] of Object.entries({
      ФИО: profile.name,
      Должность: profile.position,
      Организация: profile.organization,
      Адрес: profile.address,
      Телефон: profile.phone,
      Почта: profile.email,
      Дата: values.date,
    })) {
      if (template.fields.some((item) => item.id === field)) values[field] = value
    }
  }
  const formatted: Layout = template.structure
    ? {
        ...defaultLayout,
        size: 14,
        line: 1.5,
        indent: 12.5,
        margins: { top: 20, right: 15, bottom: 20, left: 30 },
      }
    : defaultLayout
  return {
    id: crypto.randomUUID(),
    templateId: template.id,
    title: template.title ?? template.name,
    category: template.category,
    values: { ...values, ...template.initialValues },
    body: template.initialRich !== undefined ? (template.pattern ?? '') : '',
    rich: template.initialRich,
    structure: template.structure,
    edited: template.initialRich !== undefined,
    created: now,
    updated: now,
    status: 'Черновик',
    layout: { ...formatted, ...template.layout },
  }
}
export async function assignNumber(document: DocumentRecord) {
  return db.transaction('rw', db.counters, db.documents, async () => {
    const current = (await db.documents.get(document.id)) || document
    if (current.values.number) return current
    const year = String(current.values.date || today()).slice(0, 4)
    const id = `${current.category}/${year}`
    const count = (await db.counters.get(id))?.count || 0
    await db.counters.put({ id, count: count + 1 })
    const next = {
      ...current,
      values: { ...current.values, number: `${count + 1}/${year}` },
      updated: Date.now(),
    }
    await db.documents.put(next)
    return next
  })
}
const tables = protectedTables
export async function backup() {
  return db.transaction(
    'r',
    tables.map((name) => db[name]),
    async () => {
      const entries = []
      for (const name of tables) entries.push([name, await db[name].toArray()])
      return JSON.stringify({ format: 'documentum', version: 1, ...Object.fromEntries(entries) }, null, 2)
    },
  )
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const strings = (value: Record<string, unknown>, keys: string[]) =>
  keys.every((key) => typeof value[key] === 'string')
export const validLogo = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 700_000 &&
  /^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i.test(value)
const optionalString = (value: unknown) => value === undefined || typeof value === 'string'
const optionalBoolean = (value: unknown) => value === undefined || typeof value === 'boolean'
const validStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')
const validDate = (value: unknown) =>
  typeof value === 'string' && (value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value))
const inRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const validLayout = (layout: unknown) =>
  isRecord(layout) &&
  ['serif', 'sans'].includes(String(layout.font)) &&
  inRange(layout.size, 8, 24) &&
  inRange(layout.line, 1, 2.5) &&
  inRange(layout.margin, 10, 35) &&
  inRange(layout.indent, 0, 15) &&
  (layout.margins === undefined ||
    (isRecord(layout.margins) &&
      ['top', 'right', 'bottom', 'left'].every((key) =>
        inRange((layout.margins as Record<string, unknown>)[key], 10, 35),
      ))) &&
  typeof layout.numbered === 'boolean' &&
  optionalString(layout.header) &&
  optionalString(layout.footer) &&
  (layout.logo === undefined || validLogo(layout.logo))
const validValues = (value: unknown) =>
  isRecord(value) && Object.values(value).every((item) => typeof item === 'string' || validStrings(item))
const validField = (value: unknown) =>
  isRecord(value) &&
  strings(value, ['id', 'label']) &&
  ['text', 'long', 'date', 'repeat', undefined].some((type) => type === value.type) &&
  optionalBoolean(value.required) &&
  optionalBoolean(value.advanced)
const validStructure = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) &&
    value.length <= 150 &&
    value.every(
      (item) =>
        isRecord(item) &&
        strings(item, ['id', 'label']) &&
        typeof item.enabled === 'boolean' &&
        optionalBoolean(item.caption) &&
        ['header', 'recipient', 'title', 'date', 'body', 'signature', 'approval', undefined].some(
          (kind) => kind === item.kind,
        ) &&
        Array.isArray(item.fields) &&
        item.fields.every(validField),
    ))
const validCategory = (value: unknown) => categories.some((category) => category === value)
export const validCustomTemplate = (value: unknown): value is Template =>
  isRecord(value) &&
  strings(value, ['name', 'category', 'description', 'pattern']) &&
  validCategory(value.category) &&
  optionalString(value.icon) &&
  optionalBoolean(value.project) &&
  optionalString(value.sourceDocx) &&
  optionalString(value.title) &&
  optionalString(value.initialRich) &&
  optionalString(value.legacyTemplateId) &&
  validStructure(value.structure) &&
  (value.initialValues === undefined || validValues(value.initialValues)) &&
  (value.layout === undefined || validLayout(value.layout)) &&
  Array.isArray(value.fields) &&
  value.fields.every(validField)
const validates: Record<(typeof tables)[number], (row: Record<string, unknown>) => boolean> = {
  documents: (row) =>
    strings(row, ['title', 'templateId', 'category', 'body', 'status']) &&
    statuses.some((status) => status === row.status) &&
    validCategory(row.category) &&
    inRange(row.updated, 0, 8.64e15) &&
    inRange(row.created, 0, 8.64e15) &&
    typeof row.edited === 'boolean' &&
    validValues(row.values) &&
    validStructure(row.structure) &&
    validLayout(row.layout) &&
    optionalString(row.rich) &&
    optionalBoolean(row.favorite) &&
    optionalBoolean(row.deleted) &&
    ['folder', 'color', 'bundle'].every((key) => optionalString(row[key])) &&
    (row.history === undefined ||
      (Array.isArray(row.history) &&
        row.history.every(
          (item) =>
            isRecord(item) &&
            strings(item, ['title', 'body']) &&
            optionalString(item.rich) &&
            inRange(item.timestamp, 0, 8.64e15),
        ))) &&
    (row.deadlines === undefined ||
      (isRecord(row.deadlines) &&
        Object.entries(row.deadlines).every(
          ([key, value]) =>
            ['sent', 'received', 'due', 'reply', 'check', 'reminder'].includes(key) && validDate(value),
        ))),
  profiles: (row) =>
    strings(row, ['name', 'role', 'position', 'organization', 'address', 'phone', 'email', 'extra']),
  settings: (row) =>
    row.id === 'app' &&
    ['system', 'light', 'dark'].includes(String(row.theme)) &&
    validStrings(row.favorites) &&
    optionalString(row.profileId) &&
    (row.eventCard === undefined ||
      (isRecord(row.eventCard) &&
        strings(row.eventCard, [
          'name',
          'date',
          'time',
          'place',
          'organizers',
          'attendees',
          'goal',
          'resources',
        ]))) &&
    (row.autoDefaults === undefined ||
      (isRecord(row.autoDefaults) &&
        optionalString(row.autoDefaults.recipient) &&
        optionalString(row.autoDefaults.organization) &&
        (row.autoDefaults.layout === undefined || validLayout(row.autoDefaults.layout)))) &&
    (row.order === undefined || validStrings(row.order)) &&
    (row.folders === undefined || validStrings(row.folders)) &&
    (row.phrases === undefined ||
      (isRecord(row.phrases) &&
        validStrings(row.phrases.favorites) &&
        Array.isArray(row.phrases.custom) &&
        row.phrases.custom.every(
          (phrase) =>
            isRecord(phrase) &&
            strings(phrase, ['id', 'text']) &&
            phraseCategories.some((category) => category === phrase.category),
        ))),
  custom: (row) => validCustomTemplate(row),
  contacts: (row) => strings(row, ['name', 'type', 'organization', 'address', 'details']),
  laws: (row) => strings(row, ['title', 'category', 'text', 'source', 'checked', 'note']),
  counters: (row) => typeof row.count === 'number' && Number.isSafeInteger(row.count) && row.count >= 0,
}
export async function restore(raw: string) {
  const data: unknown = JSON.parse(raw)
  if (!isRecord(data) || data.format !== 'documentum' || data.version !== 1)
    throw new Error('Неподдерживаемый формат резервной копии')
  for (const name of tables) {
    const rows = data[name]
    if (
      !Array.isArray(rows) ||
      new Set(rows.map((row) => row?.id)).size !== rows.length ||
      !rows.every(
        (row) => isRecord(row) && typeof row.id === 'string' && row.id.length > 0 && validates[name](row),
      )
    ) {
      throw new Error('Файл резервной копии повреждён')
    }
  }
  await db.transaction(
    'rw',
    tables.map((name) => db[name]),
    async () => {
      for (const name of tables) {
        await db.table(name).clear()
        await db.table(name).bulkPut(data[name] as object[])
      }
    },
  )
}
export async function clearData() {
  await db.transaction(
    'rw',
    tables.map((name) => db[name]),
    async () => {
      for (const name of tables) await db.table(name).clear()
    },
  )
}
