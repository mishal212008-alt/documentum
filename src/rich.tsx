import DOMPurify from 'dompurify'
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  Mic,
  Sparkles,
  UserRound,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react'

import { Declension, Dictation, Phrases, SmartText, type Scope } from './editor-tools'
import { formatDocument, type PhraseLibrary } from './text-tools'

export type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean }
export type Alignment = 'left' | 'center' | 'right' | 'justify'
export type Block =
  | {
      type: 'paragraph'
      runs: Run[]
      align: Alignment
      left?: number
      indent?: number
      list?: 'bullet' | 'number'
      index?: number
    }
  | { type: 'table'; rows: string[][] }
  | { type: 'break' }
export const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const textToRich = (value: string) =>
  value
    .split('\n')
    .map((line) => (line === '\f' ? '<hr>' : `<p>${escape(line) || '<br>'}</p>`))
    .join('')
const millimeters = (value: string, limit: number) =>
  /^\d+(?:\.\d+)?mm$/.test(value) && parseFloat(value) <= limit ? parseFloat(value) : undefined
export function sanitizeRich(html: string) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'div',
      'br',
      'b',
      'strong',
      'i',
      'em',
      'u',
      'span',
      'ol',
      'ul',
      'li',
      'table',
      'tbody',
      'thead',
      'tfoot',
      'tr',
      'td',
      'th',
      'hr',
    ],
    ALLOWED_ATTR: ['style', 'align'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  const root = document.createElement('div')
  root.innerHTML = clean
  root.querySelectorAll<HTMLElement>('[style],[align]').forEach((element) => {
    const style = element.style
    const align = style.textAlign || element.getAttribute('align') || ''
    const left = millimeters(style.marginLeft, 80)
    const indent = millimeters(style.textIndent, 15)
    const bold = style.fontWeight === 'bold' || Number(style.fontWeight) >= 600
    const italic = style.fontStyle === 'italic'
    const underline = style.textDecorationLine.includes('underline')
    element.removeAttribute('style')
    element.removeAttribute('align')
    if (['left', 'center', 'right', 'justify'].includes(align)) element.style.textAlign = align
    if (left !== undefined) element.style.marginLeft = `${left}mm`
    if (indent !== undefined) element.style.textIndent = `${indent}mm`
    if (bold) element.style.fontWeight = 'bold'
    if (italic) element.style.fontStyle = 'italic'
    if (underline) element.style.textDecoration = 'underline'
  })
  return root.innerHTML
}
export function readBlocks(body: string, rich?: string): Block[] {
  if (rich === undefined)
    return body
      .split('\n')
      .map((text) =>
        text === '\f' ? { type: 'break' } : { type: 'paragraph', runs: [{ text }], align: 'left' },
      )
  const root = document.createElement('div')
  root.innerHTML = sanitizeRich(rich)
  const blocks: Block[] = []
  const readRuns = (node: Node, style: Omit<Run, 'text'> = {}): Run[] => {
    if (node.nodeType === Node.TEXT_NODE) return [{ text: node.textContent || '', ...style }]
    if (!(node instanceof HTMLElement)) return []
    if (node.tagName === 'BR') return [{ text: '\n', ...style }]
    const marks = {
      bold: style.bold || ['B', 'STRONG'].includes(node.tagName) || node.style.fontWeight === 'bold',
      italic: style.italic || ['I', 'EM'].includes(node.tagName) || node.style.fontStyle === 'italic',
      underline: style.underline || node.tagName === 'U' || node.style.textDecoration === 'underline',
    }
    return Array.from(node.childNodes).flatMap((child) => readRuns(child, marks))
  }
  const paragraph = (node: Node, list?: 'bullet' | 'number', index?: number): Block => ({
    type: 'paragraph',
    runs:
      node instanceof HTMLElement &&
      node.childNodes.length === 1 &&
      node.firstChild instanceof HTMLBRElement
        ? []
        : readRuns(node),
    align: ((node instanceof HTMLElement && node.style.textAlign) || 'left') as Alignment,
    left: node instanceof HTMLElement ? millimeters(node.style.marginLeft, 80) : undefined,
    indent: node instanceof HTMLElement ? millimeters(node.style.textIndent, 15) : undefined,
    list,
    index,
  })
  const walk = (node: Node) => {
    if (!(node instanceof HTMLElement)) {
      if (node.textContent?.trim()) blocks.push(paragraph(node))
      return
    }
    if (node.tagName === 'HR') {
      blocks.push({ type: 'break' })
      return
    }
    if (node instanceof HTMLTableElement) {
      blocks.push({
        type: 'table',
        rows: Array.from(node.rows, (row) => Array.from(row.cells, (cell) => cell.textContent || '')),
      })
      return
    }
    if (['UL', 'OL'].includes(node.tagName)) {
      Array.from(node.children).forEach((child, index) =>
        blocks.push(paragraph(child, node.tagName === 'UL' ? 'bullet' : 'number', index + 1)),
      )
      return
    }
    if (
      node.tagName === 'DIV' &&
      Array.from(node.children).some((child) =>
        ['DIV', 'P', 'TABLE', 'HR', 'OL', 'UL'].includes(child.tagName),
      )
    ) {
      node.childNodes.forEach(walk)
      return
    }
    blocks.push(paragraph(node))
  }
  let inline: Node[] = []
  const flush = () => {
    if (inline.length) {
      blocks.push({ type: 'paragraph', align: 'left', runs: inline.flatMap((node) => readRuns(node)) })
      inline = []
    }
  }
  root.childNodes.forEach((node) => {
    if (node instanceof HTMLElement && ['DIV', 'P', 'TABLE', 'HR', 'OL', 'UL'].includes(node.tagName)) {
      flush()
      walk(node)
    } else inline.push(node)
  })
  flush()
  return blocks
}
export const listPrefix = (block: Extract<Block, { type: 'paragraph' }>) =>
  block.list === 'bullet' ? '• ' : block.list === 'number' ? `${block.index}. ` : ''
export function plainBlocks(blocks: Block[]) {
  return blocks
    .map((block) =>
      block.type === 'break'
        ? '\f'
        : block.type === 'table'
          ? block.rows.map((row) => row.join('\t')).join('\n')
          : listPrefix(block) +
            block.runs
              .map((run) => run.text)
              .join('')
              .replace(/\n$/, ''),
    )
    .join('\n')
}
const actions = [
  ['bold', 'Полужирный', Bold],
  ['italic', 'Курсив', Italic],
  ['underline', 'Подчёркивание', Underline],
  ['justifyLeft', 'По левому краю', AlignLeft],
  ['justifyCenter', 'По центру', AlignCenter],
  ['justifyRight', 'По правому краю', AlignRight],
  ['justifyFull', 'По ширине', AlignJustify],
  ['insertUnorderedList', 'Маркированный список', List],
  ['insertOrderedList', 'Нумерованный список', ListOrdered],
  ['undo', 'Отменить', Undo2],
  ['redo', 'Повторить', Redo2],
] as const
export function RichEditor({
  body,
  rich,
  change,
  dialog: Dialog,
  notice,
  phrases,
  changePhrases,
}: {
  dialog: ComponentType<{ title: string; onClose: () => void; children: ReactNode }>
  notice: (text: string) => void
  phrases: PhraseLibrary
  changePhrases: (library: PhraseLibrary) => void
  body: string
  rich?: string
  change: (rich: string, body: string) => void
}) {
  const editor = useRef<HTMLDivElement>(null)
  const last = useRef<string | undefined>(undefined)
  const remembered = useRef<{ range: Range; html: string } | null>(null)
  const [tool, setTool] = useState<{
    type: 'smart' | 'phrases' | 'name' | 'voice'
    html: string
    range?: Range
  }>()
  const remember = () => {
    const root = editor.current
    const selection = document.getSelection()
    if (!root || !selection?.rangeCount) return
    const range = selection.getRangeAt(0)
    if (root.contains(range.startContainer) && root.contains(range.endContainer))
      remembered.current = { range: range.cloneRange(), html: root.innerHTML }
  }
  useEffect(() => {
    document.addEventListener('selectionchange', remember)
    return () => document.removeEventListener('selectionchange', remember)
  }, [])
  const readFragment = (range: Range) => {
    const fragment = document.createElement('div')
    fragment.append(range.cloneContents())
    return fragment.innerHTML
  }
  const snapshot = (html: string) => ({ html, original: plainBlocks(readBlocks('', html)) })
  const openTool = (type: NonNullable<typeof tool>['type']) => {
    const root = editor.current
    if (!root) return
    remember()
    const saved = remembered.current
    setTool({ type, html: root.innerHTML, range: saved?.html === root.innerHTML ? saved.range : undefined })
  }
  const closeTool = () => setTool(undefined)

  const content = rich === undefined ? textToRich(body) : sanitizeRich(rich)
  useEffect(() => {
    if (editor.current && last.current !== content) {
      editor.current.innerHTML = content
      last.current = content
    }
  }, [content])
  const persist = () => {
    if (!editor.current) return
    const safe = sanitizeRich(editor.current.innerHTML)
    last.current = safe
    change(safe, plainBlocks(readBlocks('', safe)))
  }
  const command = (name: string, value?: string) => {
    editor.current?.focus()
    document.execCommand(name, false, value)
    persist()
  }
  const applyTool = (scope: Scope | 'insert', value: string, markup = false) => {
    const root = editor.current
    if (
      !root ||
      !tool ||
      root.innerHTML !== tool.html ||
      (tool.range && (!root.contains(tool.range.startContainer) || !root.contains(tool.range.endContainer)))
    ) {
      notice('Текст изменился. Откройте инструмент повторно.')
      closeTool()
      return
    }
    const target = document.createRange()
    const selected = tool.range
    if (scope === 'document') target.selectNodeContents(root)
    else if (selected) {
      target.setStart(selected.startContainer, selected.startOffset)
      target.setEnd(selected.endContainer, selected.endOffset)
    } else {
      target.selectNodeContents(root)
      target.collapse(false)
    }
    if (scope === 'insert') target.collapse(false)
    const selection = document.getSelection()
    root.focus()
    selection?.removeAllRanges()
    selection?.addRange(target)
    const atEnd = scope === 'insert' && !selected && root.textContent?.trim()
    const content = markup ? sanitizeRich(value) : scope === 'document' || atEnd ? textToRich(value) : value
    const commandName = markup || scope === 'document' || atEnd ? 'insertHTML' : 'insertText'
    if (!document.execCommand(commandName, false, content)) {
      notice('Браузер не смог вставить текст в редактор.')
      return
    }
    persist()
    closeTool()
    requestAnimationFrame(() => root.focus({ preventScroll: true }))
  }
  const selected = tool?.range && !tool.range.collapsed ? snapshot(readFragment(tool.range)) : undefined
  return (
    <>
      <div className="rich-toolbar" role="toolbar" aria-label="Форматирование">
        {actions.map(([name, label, Icon]) => (
          <button
            className="icon-button"
            type="button"
            key={name}
            title={label}
            aria-label={label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => command(name)}
          >
            <Icon size={17} />
          </button>
        ))}
        <button
          type="button"
          className="icon-button"
          title="Вставить таблицу"
          aria-label="Вставить таблицу"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            command(
              'insertHTML',
              '<table><tbody><tr><td>Заголовок</td><td>Заголовок</td></tr><tr><td>Значение</td><td>Значение</td></tr></tbody></table><p><br></p>',
            )
          }
        >
          <Table2 size={17} />
        </button>
        <button
          type="button"
          className="secondary small"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => command('insertHorizontalRule')}
        >
          Разрыв страницы
        </button>
      </div>
      <div className="button-row" aria-label="Инструменты текста">
        {(
          [
            ['smart', 'Улучшить текст', Sparkles],
            ['phrases', 'Формулировки', BookOpen],
            ['name', 'Склонить ФИО', UserRound],
            ['voice', 'Диктовка', Mic],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            className="secondary small"
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openTool(id)}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      {tool && (
        <Dialog
          title={
            {
              smart: 'Улучшить текст',
              phrases: 'Библиотека формулировок',
              name: 'Склонение ФИО',
              voice: 'Диктовка',
            }[tool.type]
          }
          onClose={closeTool}
        >
          {tool.type === 'smart' && (
            <SmartText
              initialScope={selected ? 'selection' : 'document'}
              selected={selected}
              whole={snapshot(tool.html)}
              typography={(scope, paragraphs, rewrite) => {
                const fragment = document.createElement('div')
                fragment.innerHTML = scope === 'selection' && selected ? selected.html : tool.html
                formatDocument(fragment, paragraphs, rewrite)
                return snapshot(fragment.innerHTML)
              }}
              replace={applyTool}
            />
          )}
          {tool.type === 'phrases' && (
            <Phrases
              library={phrases}
              change={changePhrases}
              insert={(value) => applyTool('insert', value)}
            />
          )}
          {tool.type === 'name' && (
            <Declension
              selected={selected?.original ?? ''}
              insert={(value) => applyTool(selected ? 'selection' : 'insert', value)}
            />
          )}
          {tool.type === 'voice' && <Dictation insert={(value) => applyTool('insert', value)} />}
        </Dialog>
      )}
      <div
        ref={editor}
        className="rich-editor"
        contentEditable
        role="textbox"
        aria-label="Текст документа"
        aria-multiline="true"
        spellCheck
        lang="ru"
        onInput={persist}
        onPaste={(event) => {
          event.preventDefault()
          command('insertText', event.clipboardData.getData('text/plain'))
        }}
        onDrop={(event) => event.preventDefault()}
      />
    </>
  )
}
