import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { listPrefix, readBlocks, type Alignment, type Run } from './rich'
import { pageMargins, validLogo, type DocumentRecord } from './store'

type PreviewRow =
  | { type: 'line'; runs: Run[]; align: Alignment; indent: number; height: number; justify: boolean }
  | { type: 'table-row'; cells: string[]; height: number }

function wrapRuns(runs: Run[], width: number, indent: number, measure: (run: Run, text: string) => number) {
  const lines: Run[][] = []
  let next: Run[] = []
  let used = 0
  let limit = width - indent
  const newLine = () => {
    lines.push(next)
    next = []
    used = 0
    limit = width
  }
  for (const run of runs) {
    const append = (text: string) => {
      const length = measure(run, text)
      if (used + length > limit && next.length) newLine()
      if (!next.length && text.trim() === '' && lines.length) return
      next.push({ ...run, text })
      used += length
    }
    for (const token of run.text.split(/(\n|[^\S\n]+)/)) {
      if (token === '\n') newLine()
      else if (token && measure(run, token) > limit) for (const char of token) append(char)
      else if (token) append(token)
    }
  }
  if (next.length || !lines.length) lines.push(next)
  return lines
}

export function Paper({
  record,
  body,
  report,
}: {
  record: DocumentRecord
  body: string
  report?: (warnings: string[]) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const node = container.current
    if (!node) return
    const sync = () => setWidth(node.clientWidth)
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const layout = record.layout
  const logo = validLogo(layout.logo) ? layout.logo : undefined
  const px = width / 210
  const fontSize = (layout.size * 25.4 * px) / 72
  const lineHeight = fontSize * layout.line
  const margins = pageMargins(layout)
  const contentWidth = width - (margins.left + margins.right) * px
  const headerHeight = layout.header ? 2 * lineHeight : 0
  const footerHeight = layout.numbered || layout.footer ? 2 * lineHeight : 0
  const pageCapacity = (297 - margins.top - margins.bottom) * px - headerHeight - footerHeight

  const pages = useMemo(() => {
    if (!width) return []
    const context = document.createElement('canvas').getContext('2d')
    const measure = (run: Run, text: string) => {
      if (!context) return text.length * fontSize * 0.6
      context.font = `${run.italic ? 'italic ' : ''}${run.bold ? 'bold ' : ''}${fontSize}px ${layout.font}`
      return context.measureText(text).width
    }
    const pages: PreviewRow[][] = [[]]
    let used = logo ? 18 * px : 0
    const nextPage = () => {
      pages.push([])
      used = 0
    }
    const add = (row: PreviewRow) => {
      if (used + row.height > pageCapacity && pages.at(-1)!.length) nextPage()
      pages.at(-1)!.push(row)
      used += row.height
    }
    for (const block of readBlocks(body || 'Текст появится после заполнения документа', record.rich)) {
      if (block.type === 'break') nextPage()
      if (block.type === 'paragraph') {
        const left = (block.left ?? 0) * px
        const indent = (block.indent ?? layout.indent) * px
        const lines = wrapRuns(
          [{ text: listPrefix(block) }, ...block.runs],
          contentWidth - 1 - left,
          indent,
          measure,
        )
        lines.forEach((runs, index) =>
          add({
            type: 'line',
            align: block.align,
            indent: left + (index === 0 ? indent : 0),
            runs,
            height: lineHeight,
            justify: block.align === 'justify' && index < lines.length - 1,
          }),
        )
      }
      if (block.type === 'table') {
        const columns = Math.max(1, ...block.rows.map((row) => row.length))
        for (const cells of block.rows) {
          const lines = cells.map((text) => wrapRuns([{ text }], contentWidth / columns - 8, 0, measure))
          const count = Math.max(1, ...lines.map((cell) => cell.length))
          const pageLines = Math.max(1, Math.floor((pageCapacity - 8) / lineHeight))
          for (let index = 0; index < count; index += pageLines) {
            add({
              type: 'table-row',
              cells: lines.map((cell) =>
                cell
                  .slice(index, index + pageLines)
                  .map((line) => line.map((run) => run.text).join(''))
                  .join('\n'),
              ),
              height: Math.min(pageLines, count - index) * lineHeight + 8,
            })
          }
        }
      }
    }
    return pages
  }, [
    width,
    body,
    record.rich,
    fontSize,
    layout.font,
    layout.indent,
    lineHeight,
    contentWidth,
    pageCapacity,
    logo,
    px,
  ])

  useEffect(() => {
    if (!report) return
    const warnings: string[] = []
    const meaningful = (rows: PreviewRow[]) =>
      rows.filter((row) => row.type === 'table-row' || row.runs.some((run) => run.text.trim()))
    if (
      pages.slice(1).some((page) => {
        const rows = meaningful(page)
        return (
          rows.length > 0 &&
          rows.every((row) => row.type === 'line' && row.runs.some((run) => /_{3,}/.test(run.text)))
        )
      })
    )
      warnings.push('Проверьте перенос подписи на отдельную страницу.')
    if (
      [...(container.current?.querySelectorAll<HTMLElement>('.paper') ?? [])].some(
        (page) => page.scrollHeight > page.clientHeight + 3 || page.scrollWidth > page.clientWidth + 3,
      )
    )
      warnings.push('В предпросмотре часть содержимого выходит за границы листа.')
    report(warnings)
  }, [pages, report])

  return (
    <div className="paper-wrap" ref={container}>
      {pages.map((page, index) => (
        <div
          className="paper"
          key={index}
          style={{
            fontFamily: layout.font,
            fontSize,
            lineHeight,
            padding: `${margins.top * px}px ${margins.right * px}px ${margins.bottom * px}px ${margins.left * px}px`,
            height: 297 * px,
          }}
        >
          {layout.header && (
            <header className="paper-header" style={{ height: headerHeight }}>
              {layout.header}
            </header>
          )}
          {logo && index === 0 && (
            <img
              className="paper-logo"
              style={{ height: 16 * px, marginBottom: 2 * px }}
              src={logo}
              alt="Логотип"
            />
          )}
          {page.map((row, position) =>
            row.type === 'table-row' ? (
              <div className="paper-table-row" key={position} style={{ height: row.height }}>
                {row.cells.map((cell, cellIndex) => (
                  <span key={cellIndex}>{cell}</span>
                ))}
              </div>
            ) : (
              <p
                key={position}
                style={{
                  height: row.height,
                  paddingLeft: row.indent,
                  textAlign: row.align,
                  textAlignLast: row.justify ? 'justify' : undefined,
                }}
              >
                {row.runs.length
                  ? row.runs.map((run, i) => (
                      <span
                        key={i}
                        style={{
                          fontWeight: run.bold ? 'bold' : undefined,
                          fontStyle: run.italic ? 'italic' : undefined,
                          textDecoration: run.underline ? 'underline' : undefined,
                        }}
                      >
                        {run.text}
                      </span>
                    ))
                  : '\u00a0'}
              </p>
            ),
          )}
          {(layout.numbered || layout.footer) && (
            <footer
              className="page-number"
              style={{ bottom: margins.bottom * px, left: margins.left * px, right: margins.right * px }}
            >
              {layout.footer}
              {layout.footer && layout.numbered ? ' · ' : ''}
              {layout.numbered && index + 1}
            </footer>
          )}
        </div>
      ))}
    </div>
  )
}
