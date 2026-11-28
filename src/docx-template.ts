import { valueOf, type Values } from './catalog'

const wordNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const xmlNS = 'http://www.w3.org/XML/1998/namespace'
const getNodes = (root: Document | Element, name: string) =>
  Array.from(root.getElementsByTagNameNS(wordNS, name))
const partName = /^word\/(document|header\d+|footer\d+)\.xml$/
function readXML(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Не удалось прочитать XML документа Word')
  return doc
}
function paragraphRuns(paragraph: Element) {
  return getNodes(paragraph, 't').filter((node) => {
    let parent = node.parentElement
    while (parent && parent.localName !== 'p') parent = parent.parentElement
    return parent === paragraph
  })
}
const variable = /{{\s*([^#/.{}][^{}]*?)\s*}}/g
export async function inspectWord(bytes: ArrayBuffer) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(bytes)
  const file = zip.file('word/document.xml')
  if (!file) throw new Error('Файл не содержит документа Word')
  if (Object.keys(zip.files).some((name) => /^word\/(vbaProject|embeddings\/|activeX\/)/i.test(name)))
    throw new Error('DOCX с макросами или встроенными объектами не поддерживается')
  const relationships = Object.keys(zip.files).filter((name) => name.endsWith('.rels'))
  for (const name of relationships) {
    const xml = readXML(await zip.file(name)!.async('string'))
    if (
      Array.from(xml.getElementsByTagNameNS('*', 'Relationship')).some(
        (node) =>
          node.getAttribute('TargetMode') === 'External' &&
          !node.getAttribute('Type')?.endsWith('/hyperlink'),
      )
    ) {
      throw new Error('DOCX со ссылками на внешние объекты не поддерживается')
    }
  }
  const doc = readXML(await file.async('string'))
  const pattern = getNodes(doc, 'p')
    .map((node) =>
      paragraphRuns(node)
        .map((run) => run.textContent || '')
        .join(''),
    )
    .join('\n')
  const parts = await Promise.all(
    Object.keys(zip.files)
      .filter((name) => partName.test(name))
      .map(async (name) => readXML(await zip.file(name)!.async('string'))),
  )
  const fields = [
    ...new Set(
      parts.flatMap((part) =>
        getNodes(part, 'p').flatMap((node) =>
          Array.from(
            paragraphRuns(node)
              .map((run) => run.textContent || '')
              .join('')
              .matchAll(variable),
            (match) => match[1].trim(),
          ),
        ),
      ),
    ),
  ]
  return { pattern, fields, sourceDocx: await zip.generateAsync({ type: 'base64' }) }
}
export async function fillWord(source: string, values: Values, project = false) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(source, { base64: true })
  for (const name of Object.keys(zip.files).filter((name) => partName.test(name))) {
    const doc = readXML(await zip.file(name)!.async('string'))
    for (const paragraph of getNodes(doc, 'p')) {
      const runs = paragraphRuns(paragraph)
      const chunks = runs.map((run) => run.textContent || '')
      const offsets = chunks.map((_, index) => chunks.slice(0, index).join('').length)
      const matches = Array.from(chunks.join('').matchAll(variable)).reverse()
      for (const match of matches) {
        const from = match.index!
        const until = from + match[0].length
        for (const [index, offset] of offsets.entries()) {
          const original = runs[index].textContent || ''
          const length = chunks[index].length
          if (offset >= until || offset + length <= from) continue
          const start = Math.max(0, from - offset)
          const end = Math.min(length, until - offset)
          const replacement = offset <= from ? valueOf(values, match[1].trim()) : ''
          runs[index].textContent = original.slice(0, start) + replacement + original.slice(end)
          runs[index].setAttributeNS(xmlNS, 'xml:space', 'preserve')
        }
      }
    }
    for (const run of getNodes(doc, 't')) {
      const lines = (run.textContent || '').split(/\r?\n/)
      if (lines.length === 1) continue
      run.textContent = lines[0]
      let after: Node = run
      for (const text of lines.slice(1)) {
        const br = doc.createElementNS(wordNS, 'w:br')
        const next = run.cloneNode(false)
        next.textContent = text
        after.parentNode?.insertBefore(br, after.nextSibling)
        br.parentNode?.insertBefore(next, br.nextSibling)
        after = next
      }
    }
    if (project && name === 'word/document.xml') {
      const body = getNodes(doc, 'body')[0]
      const paragraph = doc.createElementNS(wordNS, 'w:p')
      const run = doc.createElementNS(wordNS, 'w:r')
      const stamp = doc.createElementNS(wordNS, 'w:t')
      stamp.textContent = 'ПРОЕКТ'
      run.append(stamp)
      paragraph.append(run)
      body?.prepend(paragraph)
    }
    zip.file(name, new XMLSerializer().serializeToString(doc))
  }
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
  })
}
