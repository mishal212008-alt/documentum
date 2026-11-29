import { generate, type Template } from './catalog'
import { type DocumentRecord } from './store'
import { renderStructure } from './structure'

export function documentContent(record: DocumentRecord, template: Template) {
  if (record.edited) return { body: record.body, rich: record.rich }
  const structure = record.structure ?? template.structure
  if (structure) return renderStructure(structure, record.title, record.values)
  return {
    body: generate(
      template.legacyTemplateId
        ? { ...template, id: template.legacyTemplateId, pattern: undefined }
        : template,
      record.values,
      record.title,
    ),
    rich: undefined,
  }
}
