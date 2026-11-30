import { pageMargins, validLogo, type DocumentRecord } from './store'
import { escape, listPrefix, readBlocks, type Run } from './rich'
export type Format = 'docx' | 'pdf' | 'txt' | 'html'
const millimetersToTwips = (value: number) => Math.round((value * 1440) / 25.4)
const textType = 'text/plain;charset=utf-8'
export const filename = (title: string) =>
  title
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .slice(0, 100) || 'Документ'
const safeLogo = (value?: string) => (validLogo(value) ? value : undefined)

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function htmlDocument(record: DocumentRecord, body: string) {
  const { font, size, line, indent, header, footer, logo } = record.layout
  const margins = pageMargins(record.layout)
  const image = safeLogo(logo)
  const paragraphs = readBlocks(body, record.rich)
    .map((block) => {
      if (block.type === 'break') return '<div class="break"></div>'
      if (block.type === 'table')
        return `<table><tbody>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      const runs = block.runs.map(
        (run) =>
          `<span style="font-weight:${run.bold ? 'bold' : 'normal'};font-style:${run.italic ? 'italic' : 'normal'};text-decoration:${run.underline ? 'underline' : 'none'}">${escape(run.text)}</span>`,
      )
      return `<p style="text-align:${block.align};margin-left:${block.left ?? 0}mm;text-indent:${block.indent ?? indent}mm">${escape(listPrefix(block))}${runs.join('') || '&nbsp;'}</p>`
    })
    .join('')
  const numbers = record.layout.numbered ? '@bottom-center{content:counter(page)}' : ''
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${escape(record.title)}</title><style>@page{size:A4;margin:${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;${numbers}}body{font:${size}pt/${line} ${font};max-width:166mm;margin:2rem auto;padding:0 1rem}p{margin:0;text-indent:${indent}mm;white-space:pre-wrap;overflow-wrap:anywhere}.break{break-after:page}img{max-width:45mm;max-height:16mm}table{border-collapse:collapse;width:100%}td{border:1px solid #666;padding:4px}header,footer{margin:.5em 0} @media print{body{margin:0;padding:0;max-width:none}}</style><body>${image ? `<img alt="Логотип" src="${image}">` : ''}${header ? `<header>${escape(header)}</header>` : ''}${paragraphs}${footer ? `<footer>${escape(footer)}</footer>` : ''}</body></html>`
}
export function printDocument(record: DocumentRecord, body: string) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:1px;height:1px;bottom:0;right:0;border:0;opacity:0'
  frame.onload = () => {
    const page = frame.contentWindow
    if (!page) {
      frame.remove()
      return
    }
    page.addEventListener('afterprint', () => frame.remove(), { once: true })
    page.focus()
    page.print()
  }
  frame.srcdoc = htmlDocument(record, body)
  document.body.append(frame)
}

const fontStyles = ['normal', 'bold', 'italic', 'bolditalic'] as const
type FontStyle = (typeof fontStyles)[number]
const cachedFonts = new Map<string, Promise<string>>()
function encodedFont(path: string) {
  const cached = cachedFonts.get(path)
  if (cached) return cached
  const entry = (async () => {
    const response = await fetch(new URL(import.meta.env.BASE_URL + path, location.href))
    if (!response.ok) throw new Error('Не удалось загрузить шрифт PDF')
    const bytes = new Uint8Array(await response.arrayBuffer())
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 8192)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
    return btoa(binary)
  })().catch((error) => {
    cachedFonts.delete(path)
    throw error
  })
  cachedFonts.set(path, entry)
  return entry
}
const runStyle = (run: Run): FontStyle =>
  run.bold ? (run.italic ? 'bolditalic' : 'bold') : run.italic ? 'italic' : 'normal'

export async function exportBlob(record: DocumentRecord, body: string, format: Format): Promise<Blob> {
  if (format === 'txt') return new Blob([body.replace(/\r?\n/g, '\r\n')], { type: textType })
  if (format === 'html') return new Blob([htmlDocument(record, body)], { type: 'text/html;charset=utf-8' })
  const blocks = readBlocks(body, record.rich)
  const { font, size, line, indent, numbered, header, footer, logo } = record.layout
  const margins = pageMargins(record.layout)
  const image = safeLogo(logo)
  if (format === 'docx') {
    const {
      Document,
      Footer,
      Header,
      ImageRun,
      Packer,
      PageNumber,
      Paragraph,
      Table,
      TableRow,
      TableCell,
      TextRun,
    } = await import('docx')
    const imageData = image
      ? Uint8Array.from(atob(image.split(',')[1]), (char) => char.charCodeAt(0))
      : undefined
    const word = new Document({
      title: record.title,
      styles: {
        default: {
          document: {
            run: { font: font === 'serif' ? 'Times New Roman' : 'Arial', size: size * 2 },
            paragraph: { spacing: { line: Math.round(line * 240) } },
          },
        },
      },
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: {
                top: millimetersToTwips(margins.top),
                bottom: millimetersToTwips(margins.bottom),
                left: millimetersToTwips(margins.left),
                right: millimetersToTwips(margins.right),
              },
            },
          },
          headers: header
            ? { default: new Header({ children: [new Paragraph({ text: header })] }) }
            : undefined,
          footers:
            numbered || footer
              ? {
                  default: new Footer({
                    children: [
                      new Paragraph({
                        alignment: 'center',
                        children: [
                          ...(footer ? [new TextRun(footer + (numbered ? ' · ' : ''))] : []),
                          ...(numbered ? [new TextRun({ children: [PageNumber.CURRENT] })] : []),
                        ],
                      }),
                    ],
                  }),
                }
              : undefined,
          children: [
            ...(imageData
              ? [
                  new Paragraph({
                    children: [
                      new ImageRun({
                        type: image?.startsWith('data:image/png') ? 'png' : 'jpg',
                        data: imageData,
                        transformation: { width: 116, height: 49 },
                      }),
                    ],
                  }),
                ]
              : []),
            ...blocks.map((block, index) => {
              if (block.type === 'break') return new Paragraph({ pageBreakBefore: true })
              if (block.type === 'table')
                return new Table({
                  width: { size: 100, type: 'pct' },
                  rows: block.rows.map(
                    (row) =>
                      new TableRow({
                        children: row.map((cell) => new TableCell({ children: [new Paragraph(cell)] })),
                      }),
                  ),
                })
              return new Paragraph({
                alignment: block.align === 'justify' ? 'both' : block.align,
                keepLines: block.runs.some((run) => /_{3,}/.test(run.text)),
                keepNext: blocks
                  .slice(index + 1, index + 3)
                  .some(
                    (next) => next.type === 'paragraph' && next.runs.some((run) => /_{3,}/.test(run.text)),
                  ),

                indent: {
                  firstLine: millimetersToTwips(block.indent ?? indent),
                  left: millimetersToTwips(block.left ?? 0),
                },
                children: [
                  ...(block.list ? [new TextRun(listPrefix(block))] : []),
                  ...block.runs.flatMap((run) =>
                    run.text.split('\n').map(
                      (text, index) =>
                        new TextRun({
                          text,
                          bold: run.bold,
                          italics: run.italic,
                          underline: run.underline ? {} : undefined,
                          break: index ? 1 : undefined,
                        }),
                    ),
                  ),
                ],
              })
            }),
          ],
        },
      ],
    })
    return Packer.toBlob(word)
  }
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', putOnlyUsedFonts: true })
  const names = { bold: 'Bold', italic: 'Italic', bolditalic: 'BoldItalic' } as const
  const prefix = font === 'serif' ? 'LiberationSerif' : 'LiberationSans'
  const used = record.rich ? fontStyles : (['normal'] as const)
  await Promise.all(
    used.map(async (style) => {
      const asset =
        style === 'normal'
          ? font === 'serif'
            ? 'document.ttf'
            : 'document-sans.ttf'
          : `${prefix}-${names[style]}.ttf`
      const virtual = style + '.ttf'
      pdf.addFileToVFS(virtual, await encodedFont(asset))
      pdf.addFont(virtual, 'Document', style)
    }),
  )
  pdf.setFont('Document', 'normal')
  pdf.setFontSize(size)
  pdf.setProperties({ title: record.title })
  const step = ((size * 25.4) / 72) * line
  const bodyStart = margins.top + (size * 25.4) / 72
  const bottom = 297 - margins.bottom
  let y = bodyStart
  const addPage = () => {
    pdf.addPage()
    y = bodyStart
  }
  if (image) {
    const proportions = pdf.getImageProperties(image)
    const scale = Math.min(42 / proportions.width, 15 / proportions.height)
    pdf.addImage(image, margins.left, margins.top, proportions.width * scale, proportions.height * scale)
    y += proportions.height * scale + 2
  }
  for (const block of blocks) {
    if (block.type === 'break') {
      addPage()
      continue
    }
    if (block.type === 'table') {
      if (y + step > bottom) addPage()
      autoTable(pdf, {
        startY: y - step * 0.75,
        body: block.rows,
        theme: 'grid',
        styles: { font: 'Document', fontSize: size, cellPadding: 2, textColor: [23, 23, 23] },
        margin: margins,
      })
      y = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + step
      continue
    }
    const left = block.left ?? 0
    const width = 210 - margins.left - margins.right - left
    const rows: { parts: { text: string; run: Run; width: number }[]; width: number; offset: number }[] = []
    let row: (typeof rows)[number] = { parts: [], width: 0, offset: block.indent ?? indent }
    const advance = () => {
      rows.push(row)
      row = { parts: [], width: 0, offset: 0 }
    }
    for (const run of [{ text: listPrefix(block) }, ...block.runs]) {
      pdf.setFont('Document', runStyle(run))
      const add = (text: string) => {
        const measured = pdf.getTextWidth(text)
        if (row.width + measured > width - row.offset && row.parts.length) advance()
        if (!row.parts.length && /^\s+$/.test(text)) return
        row.parts.push({ text, run, width: measured })
        row.width += measured
      }
      for (const token of run.text.split(/(\n|[^\S\n]+)/)) {
        if (!token) continue
        if (token === '\n') {
          advance()
          continue
        }
        if (pdf.getTextWidth(token) > width - row.offset) {
          for (const char of token) add(char)
        } else add(token)
      }
    }
    if (row.parts.length || !rows.length) advance()
    for (const [index, row] of rows.entries()) {
      if (y > bottom) addPage()
      const available = width - row.offset - row.width
      let x =
        margins.left +
        left +
        row.offset +
        (block.align === 'center' ? available / 2 : block.align === 'right' ? available : 0)
      const gaps = row.parts.filter((part) => /^\s+$/.test(part.text)).length
      const extra =
        block.align === 'justify' && index < rows.length - 1 && gaps ? Math.max(0, available) / gaps : 0
      for (const { text, run, width } of row.parts) {
        pdf.setFont('Document', runStyle(run))
        pdf.text(text, x, y)
        if (run.underline && text.trim()) {
          pdf.setLineWidth(0.15)
          pdf.line(x, y + 0.5, x + width, y + 0.5)
        }
        x += width + (/^\s+$/.test(text) ? extra : 0)
      }
      y += step
    }
  }
  pdf.setFont('Document', 'normal')
  pdf.setFontSize(Math.min(10, size))
  for (let index = 1; index <= pdf.getNumberOfPages(); index++) {
    pdf.setPage(index)
    if (header)
      pdf.text(header, margins.left, Math.max(6, margins.top - 5), {
        maxWidth: 210 - margins.left - margins.right,
      })
    if (numbered || footer)
      pdf.text(
        [footer, numbered ? index : undefined].filter(Boolean).join(' · '),
        105,
        Math.min(292, bottom + 5),
        { align: 'center', maxWidth: 210 - margins.left - margins.right },
      )
  }
  return pdf.output('blob')
}
