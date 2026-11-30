import { type Field, type Template, type Values } from './catalog'
import { documentContent } from './document-content'
import { download, exportBlob, filename } from './export'
import { type DocumentRecord } from './store'

export const deadlines = {
  sent: 'Дата отправки',
  received: 'Дата получения',
  reply: 'Срок ответа',
  due: 'Срок исполнения',
  check: 'Контрольная проверка',
  reminder: 'Напоминание',
}
export const bundles = [
  {
    id: 'event',
    title: 'Организация мероприятия',
    templates: ['event-memo', 'event-order', 'event-plan', 'organizers', 'participants', 'event-report'],
  },
  {
    id: 'consumer',
    title: 'Защита прав потребителя',
    templates: ['claim', 'claim-calculation', 'consumer-complaint', 'lawsuit'],
  },
  {
    id: 'council',
    title: 'Заседание студенческого совета',
    templates: ['council-agenda', 'student-minutes', 'student-decision', 'extract'],
  },
]
const bundleField = (template: Template, field: Field): Field => {
  if (template.id === 'participants' && field.id === 'people') return { ...field, id: 'participants' }
  if (template.id === 'event-report' && field.id === 'result')
    return { ...field, label: 'Результаты мероприятия' }
  if (template.id === 'lawsuit' && field.id === 'to') return { ...field, id: 'court' }
  if (template.id === 'consumer-complaint' && field.id === 'to')
    return { ...field, id: 'agency', label: 'Подразделение Роспотребнадзора' }
  return field
}
export function bundleForm(members: Template[]) {
  const fields = new Map<string, Field>()
  for (const template of members)
    for (const field of template.fields) {
      if (field.advanced || field.id === 'date') continue
      const mapped = bundleField(template, field)
      if (!fields.has(mapped.id)) fields.set(mapped.id, mapped)
    }
  return [...fields.values()]
}
export function mappedValues(template: Template, values: Values): Values {
  return Object.fromEntries(
    template.fields.flatMap((field) => {
      const value = values[bundleField(template, field).id]
      return value === undefined ? [] : [[field.id, value]]
    }),
  )
}
export async function downloadBundle(
  items: DocumentRecord[],
  templateFor: (id: string) => Template,
  format: 'docx' | 'pdf' = 'docx',
) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const [index, item] of items.entries()) {
    const { body, rich } = documentContent(item, templateFor(item.templateId))
    zip.file(
      `${index + 1}. ${filename(item.title)}.${format}`,
      await (await exportBlob({ ...item, rich }, body, format)).arrayBuffer(),
    )
  }
  download(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), 'Комплект документов.zip')
}
const icalText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/[,;]/g, (char) => '\\' + char)
const encoder = new TextEncoder()
function foldLine(line: string) {
  let segment = ''
  const segments: string[] = []
  for (const char of line) {
    if (encoder.encode(segment + char).length > 75) {
      segments.push(segment)
      segment = ' '
    }
    segment += char
  }
  return [...segments, segment].join('\r\n')
}
export function exportCalendar(items: DocumentRecord[]) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Documentum//Local deadlines//RU',
    'CALSCALE:GREGORIAN',
  ]
  for (const item of items)
    for (const [key, date] of Object.entries(item.deadlines || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || key === 'sent' || key === 'received') continue
      rows.push(
        'BEGIN:VEVENT',
        `UID:${item.id}-${key}@documentum.local`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`,
        `SUMMARY:${icalText(`${deadlines[key as keyof typeof deadlines]} — ${item.title}`)}`,
      )
      if (key === 'reminder')
        rows.push(
          'BEGIN:VALARM',
          'TRIGGER:PT0M',
          'ACTION:DISPLAY',
          `DESCRIPTION:${icalText(item.title)}`,
          'END:VALARM',
        )
      rows.push('END:VEVENT')
    }
  rows.push('END:VCALENDAR')
  download(
    new Blob([rows.map(foldLine).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }),
    'Сроки документов.ics',
  )
}
