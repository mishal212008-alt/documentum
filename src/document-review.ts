import { valueOf, type Template } from './catalog'
import type { DocumentRecord } from './store'

export function reviewDocument(record: DocumentRecord, template: Template, text: string) {
  const notices: string[] = []
  if (!record.title.trim()) notices.push('Укажите название документа.')
  const placeholders = Array.from(
    new Set(text.match(/\[[^\]\n]*[А-Яа-яЁё][^\]\n]*\]|\{\{[^{}\n]+\}\}/gu) ?? []),
  )
  if (placeholders.length)
    notices.push(
      `Замените заполнители: ${placeholders.slice(0, 6).join(', ')}${placeholders.length > 6 ? ' и другие' : ''}.`,
    )
  const structure = record.structure ?? template.structure
  if (record.edited) {
    const headings = text.split('\n').map((line) => line.trim().toLocaleLowerCase('ru-RU'))
    if (
      structure?.some((block) => block.enabled && block.kind === 'title') &&
      record.title.trim() &&
      !headings.includes(record.title.trim().toLocaleLowerCase('ru-RU'))
    )
      notices.push('В тексте не найден отдельный заголовок с названием документа.')
    if (
      structure?.some((block) => block.enabled && block.kind === 'signature') &&
      !/_{3,}|подпись/iu.test(text)
    )
      notices.push('Проверьте реквизиты подписи в отредактированном тексте.')
    return notices
  }
  if (!structure) {
    const missing = template.fields.filter((field) => field.required && !valueOf(record.values, field.id))
    if (missing.length)
      notices.push(`Заполните обязательные реквизиты: ${missing.map((field) => field.label).join(', ')}.`)
    return notices
  }
  const active = structure.filter((block) => block.enabled)
  const empty = active.filter(
    (block) =>
      block.fields.length &&
      block.kind !== 'signature' &&
      !block.fields.some((field) => valueOf(record.values, field.id)),
  )
  if (empty.length)
    notices.push(`Проверьте включённые блоки без данных: ${empty.map((block) => block.label).join(', ')}.`)
  const narrative = new Set(['body', 'facts', 'directives', 'agenda', 'subject'])
  if (
    !active.some(
      (block) => narrative.has(block.id) && block.fields.some((field) => valueOf(record.values, field.id)),
    )
  ) {
    notices.push('Проверьте содержание: не найден заполненный основной блок документа.')
  }
  return notices
}
