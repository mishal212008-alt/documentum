import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Copy,
  Download,
  File,
  FilePlus2,
  FileText,
  GraduationCap,
  House,
  LayoutGrid,
  Menu,
  Moon,
  Plus,
  Printer,
  Scale,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Trash2,
  UserRound,
  X,
  Building2,
} from 'lucide-react'
import {
  categories,
  defaultFavoriteIds,
  templates,
  valueOf,
  type Field,
  type TemplateIcon,
  type Template,
} from './catalog'
import {
  assignNumber,
  backup,
  clearData,
  db,
  newDocument,
  restore,
  statuses,
  pageMargins,
  type Contact,
  type DocumentRecord,
  type Law,
  type Profile,
  type Settings,
  type Status,
  type Layout,
} from './store'
import { download, exportBlob, filename, printDocument, type Format } from './export'
import { Calendar, Contacts, Legislation, TemplateTools } from './tools'
import { bundleForm, bundles, deadlines, downloadBundle, exportCalendar, mappedValues } from './workflow'
import { fillWord } from './docx-template'
import { Calculator } from './calculator'
import { Assistant, assistantEnabled } from './assistant'
import { emptyPhraseLibrary, type PhraseLibrary } from './text-tools'
import { RichEditor, textToRich } from './rich'
import { Paper } from './paper'
import { SecurityGate, VaultSettings } from './security'
import { decryptBackup, encryptedBackup } from './vault'
import { structuralTemplates, structureFields } from './structure'
import { DocumentTitle, MemoExamples, StructureControls } from './structure-controls'
import { guideFor } from './document-guides'
import { reviewDocument } from './document-review'
import { AutomaticComposer } from './automation-controls'
import { documentContent } from './document-content'
import './style.css'
import { UpdateNotice, UpdateSettings } from './pwa-controls'
import { discardDocumentWrites, persistDocument } from './draft-writes'

const categoryIcons = [Building2, Scale, BriefcaseBusiness, GraduationCap, UserRound]
const sections = [
  'Избранные шаблоны',
  'Категории документов',
  'Недавние документы',
  'Черновики',
  'Статистика',
]
const baseSettings: Settings = {
  id: 'app',
  theme: 'system',
  favorites: structuralTemplates.slice(0, 3).map((item) => item.id),
}
const initialProfile: Omit<Profile, 'id'> = {
  name: '',
  role: 'Физическое лицо',
  position: '',
  organization: '',
  address: '',
  phone: '',
  email: '',
  extra: '',
}
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const navItems = [
  { id: 'home', label: 'Главная', icon: House },
  { id: 'catalog', label: 'Шаблоны', icon: LayoutGrid },
  { id: 'archive', label: 'Архив', icon: Archive },
  { id: 'profile', label: 'Профиль', icon: UserRound },
] as const
type Page = (typeof navItems)[number]['id']
type Mode = 'quick' | 'advanced' | 'free'
const defaults = structuralTemplates

function IconButton({
  label,
  children,
  onClick,
  active = false,
}: {
  label: string
  children: ReactNode
  onClick: () => void
  active?: boolean
}) {
  return (
    <button
      type="button"
      className={`icon-button ${active ? 'active' : ''}`}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    const focusable = () =>
      Array.from(
        panel.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled):not([type=hidden]), textarea:not(:disabled), select:not(:disabled), a[href]',
        ) || [],
      ).filter((element) => element.getClientRects().length)
    document.body.style.overflow = 'hidden'
    focusable()[0]?.focus({ preventScroll: true })
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
      if (event.key !== 'Tab') return
      const controls = focusable()
      const first = controls[0]
      const last = controls.at(-1)
      if (
        !panel.current?.contains(document.activeElement) ||
        document.activeElement === (event.shiftKey ? first : last)
      ) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', handler)
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div className="overlay" onClick={onClose}>
      <section
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="handle" />
        <div className="section-heading">
          <h2>{title}</h2>
          <IconButton label="Закрыть" onClick={onClose}>
            <X size={21} />
          </IconButton>
        </div>
        {children}
      </section>
    </div>
  )
}
function CategoryIcon({
  category,
  size = 21,
  icon,
}: {
  category: string
  size?: number
  icon?: TemplateIcon
}) {
  const index = categories.findIndex((item) => item === category)
  const icons = {
    Документ: FileText,
    Весы: Scale,
    Организация: Building2,
    Портфель: BriefcaseBusiness,
    Образование: GraduationCap,
    Профиль: UserRound,
  }
  const Icon = (icon && icons[icon]) || categoryIcons[index] || FileText
  return (
    <span className={`category-icon tone-${index}`}>
      <Icon size={size} strokeWidth={1.8} />
    </span>
  )
}
function TemplateCard({
  item,
  saved,
  onStar,
  onOpen,
}: {
  item: Template
  saved: boolean
  onStar: () => void
  onOpen: () => void
}) {
  return (
    <article className="template-card">
      <div className="card-top">
        <CategoryIcon category={item.category} icon={item.icon} />
        <IconButton label={saved ? 'Убрать из избранного' : 'В избранное'} active={saved} onClick={onStar}>
          <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} />
        </IconButton>
      </div>
      <button className="card-content" onClick={onOpen}>
        <span className="card-tag">{item.category}</span>
        <strong>{item.name}</strong>
        <span className="card-description">{item.description}</span>
      </button>
      <button className="card-action" onClick={onOpen}>
        Использовать <ArrowRight size={15} />
      </button>
    </article>
  )
}
function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <FileText size={24} />
      </span>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      {action}
    </div>
  )
}
function FieldInput({
  field,
  value,
  update,
}: {
  field: Field
  value: string | string[] | undefined
  update: (value: string | string[]) => void
}) {
  const list = Array.isArray(value) ? value : ['']
  if (field.type === 'repeat')
    return (
      <div className="field">
        <span>
          {field.label}
          {field.required && ' *'}
        </span>
        {list.map((item, index) => (
          <div className="input-row" key={index}>
            <input
              aria-label={`${field.label} ${index + 1}`}
              value={item}
              onChange={(event) =>
                update(list.map((entry, position) => (position === index ? event.target.value : entry)))
              }
            />
            <IconButton
              label={`Удалить строку ${index + 1}`}
              onClick={() =>
                update(list.length === 1 ? [''] : list.filter((_, position) => position !== index))
              }
            >
              <X size={16} />
            </IconButton>
          </div>
        ))}
        <button className="plain small" type="button" onClick={() => update([...list, ''])}>
          <Plus size={15} /> Добавить строку
        </button>
      </div>
    )
  return (
    <label className="field">
      <span>
        {field.label}
        {field.required && ' *'}
      </span>
      {field.type === 'long' ? (
        <textarea
          rows={4}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => update(event.target.value)}
        />
      ) : (
        <input
          type={field.type === 'date' ? 'date' : 'text'}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => update(event.target.value)}
        />
      )}
    </label>
  )
}
function Editor({
  record,
  template,
  apply,
  close,
  notice,
  reloadTemplates,
  phrases,
  changePhrases,
  rememberLayout,
}: {
  record: DocumentRecord
  template: Template
  apply: (record: DocumentRecord) => Promise<void>
  close: () => void
  reloadTemplates: () => Promise<void>
  phrases: PhraseLibrary
  changePhrases: (library: PhraseLibrary) => void
  rememberLayout: (layout: Layout) => void
  notice: (value: string) => void
}) {
  const [tab, setTab] = useState<'form' | 'edit' | 'preview'>(
    template.initialRich !== undefined ? 'edit' : 'form',
  )
  const [mode, setMode] = useState<Mode>(template.id === 'free' ? 'free' : 'quick')
  const [busy, setBusy] = useState(false)
  const [actions, setActions] = useState(false)
  const [format, setFormat] = useState(false)
  const [details, setDetails] = useState('')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [laws, setLaws] = useState<Law[]>([])
  const [lookup, setLookup] = useState('')
  const openDetails = (value: string) => {
    setLookup('')
    setDetails(value)
    if (value === 'contacts')
      void db.contacts
        .toArray()
        .then(setContacts)
        .catch(() => notice('Не удалось открыть справочник'))
    if (value === 'laws')
      void db.laws
        .toArray()
        .then(setLaws)
        .catch(() => notice('Не удалось открыть нормы'))
  }
  const recordAppend = (part: string) =>
    set({
      body: [body, part].filter(Boolean).join('\n\n'),
      rich: rich ? rich + textToRich('\n' + part) : undefined,
      edited: true,
    })
  const { body, rich } = documentContent(record, template)
  const formattedRecord = { ...record, rich }
  const structure = record.structure ?? template.structure
  const guide = guideFor(template.id, record.title)
  const enabledFields = structure
    ? structure.filter((item) => item.enabled).flatMap((item) => item.fields)
    : template.fields
  const useSource = record.edited ? undefined : template.sourceDocx
  const presets: Record<string, Partial<Layout>> = {
    'Деловое письмо': { font: 'sans', size: 11, line: 1.45, margin: 22, indent: 0 },
    'Распорядительный документ': { font: 'serif', size: 12, line: 1.5, margin: 23, indent: 12 },
    'Судебный документ': { font: 'serif', size: 12, line: 1.5, margin: 25, indent: 0 },
  }
  const title = record.title
  const set = (patch: Partial<DocumentRecord>) =>
    void apply({ ...record, ...patch, updated: Date.now() }).catch(() =>
      notice('Не удалось сохранить изменения'),
    )
  const recordValue = (id: string, value: string | string[]) =>
    set({ values: { ...record.values, [id]: value } })
  const missing =
    mode !== 'free' && !record.edited
      ? template.fields.filter((item) => item.required && !valueOf(record.values, item.id))
      : []
  const saveReady = async () => {
    if (!title.trim() || missing.length || !body.trim()) {
      notice(
        !title.trim()
          ? 'Укажите название документа'
          : missing.length
            ? `Заполните: ${missing.map((item) => item.label).join(', ')}`
            : 'Введите текст документа',
      )
      return
    }
    if (review.length && !confirm(['Проверка документа', ...review, 'Сохранить черновик?'].join('\n\n')))
      return
    try {
      await apply({
        ...record,
        history: [...(record.history || []), { timestamp: Date.now(), body, title, rich }].slice(-30),
        updated: Date.now(),
      })
      notice('Документ сохранён в архиве')
    } catch {
      notice('Не удалось сохранить документ')
    }
  }
  const review = reviewDocument(record, template, body)
  const approveExport = () => {
    if (!body.trim()) {
      notice('Введите текст документа')
      return false
    }
    return (
      review.length === 0 || confirm([`Проверка документа`, ...review, 'Продолжить экспорт?'].join('\n\n'))
    )
  }
  const runExport = async (type: Format) => {
    if (!approveExport()) return
    setBusy(true)
    try {
      download(
        type === 'docx' && useSource
          ? await fillWord(useSource, record.values, template.project)
          : await exportBlob(formattedRecord, body, type),
        `${filename(title)}.${type}`,
      )
      notice('Файл подготовлен')
    } catch {
      notice('Не удалось подготовить файл')
    } finally {
      setBusy(false)
    }
  }
  const share = async () => {
    if (!approveExport()) return
    setBusy(true)
    try {
      const file = new window.File(
        [await exportBlob(formattedRecord, body, 'pdf')],
        `${filename(title)}.pdf`,
        {
          type: 'application/pdf',
        },
      )
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title })
      else {
        download(file, file.name)
        notice('PDF скачан для отправки')
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        notice('Не удалось поделиться документом')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="editor">
      <button className="plain back" onClick={close}>
        <ArrowLeft size={17} /> Назад
      </button>
      <div className="page-head">
        <div>
          <p className="eyebrow">{template.category}</p>
          <h1>{title || 'Новый документ'}</h1>
          <p className="muted">
            <Check size={15} /> Автосохранение на устройстве
          </p>
        </div>
        <button className="primary" onClick={() => void saveReady()}>
          <Check size={18} /> Сохранить
        </button>
      </div>
      <div className="tabs" aria-label="Режим документа">
        {(
          [
            ['form', 'Заполнение'],
            ['edit', 'Редактор'],
            ['preview', 'Предпросмотр'],
          ] as const
        ).map(([value, label]) => (
          <button className={tab === value ? 'selected' : ''} onClick={() => setTab(value)} key={value}>
            {label}
          </button>
        ))}
      </div>
      <div className="editor-grid">
        <section className="panel editor-panel">
          {tab === 'form' && (
            <>
              {!structure && (
                <div className="mode-row">
                  {(
                    [
                      ['quick', 'Быстрый'],
                      ['advanced', 'Расширенный'],
                      ['free', 'Свободный'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      className={mode === value ? 'chip selected' : 'chip'}
                      onClick={() => {
                        setMode(value)
                        if (value === 'free' && !record.edited)
                          set({ edited: true, body: template.id === 'free' ? '' : body })
                      }}
                      key={value}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {template.id === 'structured-universal' ? (
                <DocumentTitle title={title} change={(title) => set({ title })} />
              ) : (
                <label className="field">
                  <span>Название документа *</span>
                  <input value={title} onChange={(event) => set({ title: event.target.value })} />
                </label>
              )}
              {structure && (
                <>
                  {guide && (
                    <button className="secondary small" onClick={() => openDetails('guide')}>
                      Памятка и примеры
                    </button>
                  )}
                  <StructureControls items={structure} change={(structure) => set({ structure })} />
                  {title === 'Служебная записка' &&
                    structure.some((item) => item.id === 'body' && item.enabled) && (
                      <MemoExamples
                        apply={(text) => {
                          if (
                            !valueOf(record.values, 'details') ||
                            confirm('Заменить основное содержание выбранным примером?')
                          )
                            recordValue('details', text)
                        }}
                      />
                    )}
                </>
              )}
              {mode === 'free' ? (
                <label className="field">
                  <span>Текст документа</span>
                  <textarea
                    rows={14}
                    value={body}
                    onChange={(event) => set({ body: event.target.value, edited: true, rich: undefined })}
                  />
                </label>
              ) : (
                <>
                  {record.edited && (
                    <div className="inline-note">
                      Текст изменён вручную.{' '}
                      <button
                        className="plain"
                        onClick={() => {
                          if (confirm('Заменить отредактированный текст данными формы?'))
                            set({ edited: false, body: '', rich: undefined })
                        }}
                      >
                        Сформировать заново
                      </button>
                    </div>
                  )}
                  <div className="button-row">
                    {enabledFields.some((field) =>
                      ['to', 'from', 'event', 'people'].includes(field.id),
                    ) && (
                      <button className="secondary small" onClick={() => openDetails('contacts')}>
                        Из справочника
                      </button>
                    )}
                    {enabledFields.some((field) => field.id === 'law') && (
                      <button className="secondary small" onClick={() => openDetails('laws')}>
                        Вставить норму
                      </button>
                    )}
                    {enabledFields.some((field) => field.id === 'number') && (
                      <button
                        className="secondary small"
                        onClick={() =>
                          void assignNumber(record)
                            .then(apply)
                            .catch(() => notice('Не удалось присвоить номер'))
                        }
                      >
                        Присвоить номер
                      </button>
                    )}
                  </div>
                  {enabledFields
                    .filter((field) => structure || mode === 'advanced' || !field.advanced)
                    .map((field) => (
                      <FieldInput
                        key={field.id}
                        field={field}
                        value={record.values[field.id]}
                        update={(value) => recordValue(field.id, value)}
                      />
                    ))}
                </>
              )}
            </>
          )}
          {tab === 'edit' && (
            <>
              <div className="mode-row">
                <button className="secondary small" onClick={() => setFormat(!format)}>
                  <Settings2 size={17} /> Оформление
                </button>
              </div>
              {format && (
                <div className="layout-fields">
                  <label className="field">
                    <span>Стиль документа</span>
                    <select
                      value=""
                      onChange={(event) => {
                        const preset = presets[event.target.value]
                        if (preset) set({ layout: { ...record.layout, ...preset, margins: undefined } })
                      }}
                    >
                      <option value="">Выбрать стиль</option>
                      {Object.keys(presets).map((label) => (
                        <option key={label}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Шрифт</span>
                    <select
                      value={record.layout.font}
                      onChange={(event) =>
                        set({ layout: { ...record.layout, font: event.target.value as 'serif' | 'sans' } })
                      }
                    >
                      <option value="serif">С засечками</option>
                      <option value="sans">Без засечек</option>
                    </select>
                  </label>
                  {(
                    [
                      ['size', 'Размер, пт', 8, 24, 1],
                      ['line', 'Интервал', 1, 2.5, 0.05],
                      ['indent', 'Отступ, мм', 0, 15, 1],
                    ] as const
                  ).map(([key, label, min, max, step]) => (
                    <label className="field" key={key}>
                      <span>{label}</span>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={record.layout[key]}
                        onChange={(event) =>
                          set({ layout: { ...record.layout, [key]: +event.target.value } })
                        }
                      />
                      <output>{record.layout[key]}</output>
                    </label>
                  ))}
                  {(['top', 'right', 'bottom', 'left'] as const).map((side) => {
                    const labels = {
                      top: 'Верхнее поле',
                      right: 'Правое поле',
                      bottom: 'Нижнее поле',
                      left: 'Левое поле',
                    }
                    const margins = pageMargins(record.layout)
                    return (
                      <label className="field" key={side}>
                        <span>{labels[side]}, мм</span>
                        <input
                          type="range"
                          min={10}
                          max={35}
                          step={1}
                          value={margins[side]}
                          onChange={(event) =>
                            set({
                              layout: {
                                ...record.layout,
                                margins: { ...margins, [side]: +event.target.value },
                              },
                            })
                          }
                        />
                        <output>{margins[side]}</output>
                      </label>
                    )
                  })}
                  {(
                    [
                      ['header', 'Верхний колонтитул'],
                      ['footer', 'Нижний колонтитул'],
                    ] as const
                  ).map(([key, label]) => (
                    <label className="field" key={key}>
                      <span>{label}</span>
                      <input
                        value={record.layout[key] || ''}
                        onChange={(event) =>
                          set({ layout: { ...record.layout, [key]: event.target.value } })
                        }
                      />
                    </label>
                  ))}
                  <label className="field">
                    <span>Логотип (PNG или JPEG)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (!file) return
                        if (file.size > 500_000 || !['image/png', 'image/jpeg'].includes(file.type)) {
                          notice('Выберите PNG или JPEG до 500 КБ')
                          return
                        }
                        const reader = new FileReader()
                        reader.onload = () =>
                          set({ layout: { ...record.layout, logo: String(reader.result) } })
                        reader.readAsDataURL(file)
                      }}
                    />
                  </label>
                  {record.layout.logo && (
                    <button
                      className="plain"
                      onClick={() => set({ layout: { ...record.layout, logo: undefined } })}
                    >
                      Удалить логотип
                    </button>
                  )}
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={record.layout.numbered}
                      onChange={(event) =>
                        set({ layout: { ...record.layout, numbered: event.target.checked } })
                      }
                    />{' '}
                    Нумерация страниц
                  </label>
                </div>
              )}
              <RichEditor
                body={body}
                rich={rich}
                dialog={Sheet}
                notice={notice}
                phrases={phrases}
                changePhrases={changePhrases}
                change={(rich, body) => set({ rich, body, edited: true })}
              />
            </>
          )}
          {tab === 'preview' && <Paper record={formattedRecord} body={body} />}
        </section>
        <aside className="editor-aside">
          <div className="panel export-panel">
            <h3>Документ</h3>
            <button className="plain" onClick={() => openDetails('review')}>
              <Check size={17} /> Проверить документ
            </button>
            {useSource && <p className="tool-hint muted">Word использует исходное оформление шаблона.</p>}
            <label className="field">
              <span>Статус</span>
              <select
                value={record.status}
                onChange={(event) => set({ status: event.target.value as Status })}
              >
                {statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <button className="secondary" disabled={busy} onClick={() => void runExport('docx')}>
              <Download size={17} /> Скачать Word
            </button>
            <button className="secondary" disabled={busy} onClick={() => void runExport('pdf')}>
              <Download size={17} /> Скачать PDF
            </button>
            <button className="plain" onClick={() => openDetails('deadlines')}>
              <CalendarDays size={16} /> Сроки
            </button>
            <button className="plain" onClick={() => setActions(true)}>
              Другие действия <ChevronRight size={16} />
            </button>
          </div>
          {tab !== 'preview' && (
            <div className="mini-preview">
              <Paper record={formattedRecord} body={body} />
            </div>
          )}
        </aside>
      </div>
      {details === 'review' && (
        <Sheet title="Проверка документа" onClose={() => setDetails('')}>
          {review.length ? (
            <ul>
              {review.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>Заполнители и пропуски в проверяемых реквизитах не найдены.</p>
          )}
          <p className="tool-hint muted">
            {record.edited
              ? 'Текст изменён вручную. Проверьте реквизиты и структуру по предпросмотру.'
              : 'Проверка учитывает выбранную структуру и заполнение полей.'}
          </p>
          <button
            className="primary"
            onClick={() => {
              setTab('form')
              setDetails('')
            }}
          >
            К заполнению
          </button>
        </Sheet>
      )}
      {details === 'guide' && guide && (
        <Sheet title="Памятка и примеры" onClose={() => setDetails('')}>
          <p>{guide.lead}</p>
          <ul>
            {guide.checks.map((check) => (
              <li key={check}>{check}</li>
            ))}
          </ul>
          <div className="sheet-list">
            {guide.examples.map((example) => (
              <button
                key={example.name}
                onClick={() => {
                  if (record.edited) {
                    notice('Сформируйте текст заново в разделе «Заполнение», чтобы использовать пример.')
                    setDetails('')
                    return
                  }
                  if (
                    Object.keys(example.values).some((key) => valueOf(record.values, key)) &&
                    !confirm('Заменить заполненные реквизиты и текст полями примера?')
                  )
                    return
                  const values = { ...record.values, ...example.values }
                  const next = structure?.map((block) =>
                    block.fields.some((field) => Object.hasOwn(example.values, field.id))
                      ? { ...block, enabled: true }
                      : block,
                  )
                  set({ values, structure: next })
                  setDetails('')
                }}
              >
                <FileText size={18} /> {example.name}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {actions && (
        <Sheet title="Действия с документом" onClose={() => setActions(false)}>
          <div className="sheet-list">
            <button
              onClick={() => {
                const name = prompt('Название собственного шаблона', title)?.trim()
                if (!name) return
                const saved: Template = {
                  id: crypto.randomUUID(),
                  name,
                  title,
                  category: record.category,
                  description: 'Сохранён из документа',
                  fields: structure ? structureFields(structure) : template.fields,
                  layout: record.layout,
                  pattern: record.edited ? body : (template.pattern ?? body),
                  structure: record.edited ? undefined : structure,
                  initialValues: record.values,
                  initialRich: record.edited ? (rich ?? textToRich(body)) : undefined,
                  sourceDocx: useSource,
                  project: template.project,
                  legacyTemplateId:
                    !record.edited && !structure && template.pattern === undefined
                      ? template.id
                      : template.legacyTemplateId,
                }
                void db.custom
                  .add(saved)
                  .then(reloadTemplates)
                  .then(() => {
                    setActions(false)
                    notice('Собственный шаблон сохранён')
                  })
                  .catch(() => notice('Не удалось сохранить шаблон'))
              }}
            >
              <Bookmark size={18} /> Сохранить как шаблон
            </button>
            <button
              onClick={() => {
                rememberLayout(record.layout)
                setActions(false)
                notice('Оформление сохранено для новых автоматических документов')
              }}
            >
              <Bookmark size={18} /> Использовать оформление для новых документов
            </button>
            <button onClick={() => void runExport('txt')} disabled={busy}>
              <FileText size={18} /> Скачать TXT
            </button>
            <button onClick={() => void runExport('html')} disabled={busy}>
              <File size={18} /> Скачать HTML
            </button>
            {assistantEnabled && (
              <button
                onClick={() => {
                  setActions(false)
                  openDetails('assistant')
                }}
              >
                <Sparkles size={18} /> ИИ-помощник
              </button>
            )}
            <button
              onClick={() => {
                setActions(false)
                openDetails('calculator')
              }}
            >
              <Scale size={18} /> Калькулятор
            </button>
            <button
              onClick={() => {
                setActions(false)
                openDetails('history')
              }}
            >
              <Archive size={18} /> История сохранений
            </button>
            <button onClick={() => void share()} disabled={busy}>
              <Share2 size={18} /> Поделиться
            </button>
            <button
              onClick={() => {
                if (approveExport()) printDocument(formattedRecord, body)
              }}
            >
              <Printer size={18} /> Распечатать
            </button>
            <button
              onClick={() =>
                void navigator.clipboard.writeText(body).then(
                  () => notice('Текст скопирован'),
                  () => notice('Не удалось скопировать текст'),
                )
              }
            >
              <Clipboard size={18} /> Скопировать текст
            </button>
          </div>
        </Sheet>
      )}
      {details === 'deadlines' && (
        <Sheet title="Сроки документа" onClose={() => setDetails('')}>
          <div className="layout-fields">
            {Object.entries(deadlines).map(([key, label]) => (
              <label key={key} className="field">
                <span>{label}</span>
                <input
                  type="date"
                  value={record.deadlines?.[key] || ''}
                  onChange={(event) =>
                    set({ deadlines: { ...record.deadlines, [key]: event.target.value } })
                  }
                />
              </label>
            ))}
          </div>
          <button
            className="secondary"
            disabled={
              !Object.entries(record.deadlines || {}).some(
                ([key, date]) => !['sent', 'received'].includes(key) && date,
              )
            }
            onClick={() => exportCalendar([record])}
          >
            <Download size={17} /> Скачать ICS
          </button>
        </Sheet>
      )}
      {details === 'history' && (
        <Sheet title="История сохранений" onClose={() => setDetails('')}>
          <div className="sheet-list">
            {(record.history || [])
              .slice()
              .reverse()
              .map((item, index) => (
                <button
                  key={index}
                  onClick={() => {
                    if (confirm('Восстановить эту версию текста и названия?')) {
                      set({ body: item.body, title: item.title, edited: true, rich: item.rich })
                      setDetails('')
                    }
                  }}
                >
                  {new Date(item.timestamp).toLocaleString('ru-RU')} · {item.title}
                </button>
              ))}
            {!record.history?.length && (
              <p className="muted">Версий пока нет. Нажмите «Сохранить», чтобы создать версию.</p>
            )}
          </div>
        </Sheet>
      )}
      {details === 'assistant' && (
        <Sheet title="ИИ-помощник" onClose={() => setDetails('')}>
          <Assistant
            body={body}
            insert={(value) => {
              recordAppend(value)
              setTab('edit')
              setDetails('')
            }}
          />
        </Sheet>
      )}
      {details === 'calculator' && (
        <Sheet title="Калькулятор" onClose={() => setDetails('')}>
          <Calculator
            insert={(value) => {
              if (template.fields.some((field) => field.id === 'calculation') && !record.edited) {
                recordValue('calculation', value)
                setMode('advanced')
                setTab('form')
              } else {
                recordAppend(value)
                setTab('edit')
              }
              setDetails('')
            }}
          />
        </Sheet>
      )}
      {details === 'contacts' && (
        <Sheet title="Выбрать запись" onClose={() => setDetails('')}>
          <label className="field">
            <span>Поиск</span>
            <input value={lookup} onChange={(event) => setLookup(event.target.value)} />
          </label>
          <div className="sheet-list">
            {contacts
              .filter((item) =>
                [item.name, item.organization, item.type]
                  .join(' ')
                  .toLowerCase()
                  .includes(lookup.toLowerCase()),
              )
              .map((item) => (
                <div className="contact-pick" key={item.id}>
                  <strong>{item.name}</strong>
                  <div className="button-row">
                    {template.fields
                      .filter((field) => ['to', 'from', 'event', 'people'].includes(field.id))
                      .map((field) => (
                        <button
                          className="secondary small"
                          key={field.id}
                          onClick={() => {
                            const value =
                              field.id === 'event'
                                ? item.name
                                : [item.name, item.organization, item.address, item.details]
                                    .filter(Boolean)
                                    .join(', ')
                            const old = record.values[field.id]
                            recordValue(
                              field.id,
                              field.type === 'repeat'
                                ? [...(Array.isArray(old) ? old.filter(Boolean) : []), value]
                                : value,
                            )
                            setDetails('')
                          }}
                        >
                          {field.label}
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            {!contacts.length && <p className="muted">Добавьте запись в справочнике через профиль.</p>}
          </div>
        </Sheet>
      )}
      {details === 'laws' && (
        <Sheet title="Вставить правовую норму" onClose={() => setDetails('')}>
          <label className="field">
            <span>Поиск</span>
            <input value={lookup} onChange={(event) => setLookup(event.target.value)} />
          </label>
          <div className="sheet-list">
            {laws
              .filter((item) =>
                [item.title, item.text, item.category]
                  .join(' ')
                  .toLowerCase()
                  .includes(lookup.toLowerCase()),
              )
              .map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    const part = [
                      item.title,
                      item.text,
                      item.source && 'Источник: ' + item.source,
                      item.checked && item.source
                        ? 'Дата проверки, указанная пользователем: ' + item.checked
                        : 'Правовая ссылка не проверена',
                    ]
                      .filter(Boolean)
                      .join('\n')
                    if (record.edited) {
                      recordAppend(part)
                      setTab('edit')
                    } else
                      set({
                        values: {
                          ...record.values,
                          law: [valueOf(record.values, 'law'), part].filter(Boolean).join('\n\n'),
                          source: item.source,
                          verified: item.checked,
                        },
                      })
                    setDetails('')
                  }}
                >
                  {item.title} · {item.category}
                </button>
              ))}
            {!laws.length && (
              <p className="muted">Сохраните норму в справочнике законодательства через профиль.</p>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}
function App({ security }: { security: Parameters<typeof VaultSettings>[0]['security'] }) {
  const [page, setPage] = useState<Page>('home')
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [custom, setCustom] = useState<Template[]>([])
  const [settings, setSettings] = useState<Settings>(baseSettings)
  const [ready, setReady] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [active, setActive] = useState('')
  const [sheet, setSheet] = useState('')
  const [autoContacts, setAutoContacts] = useState<Contact[]>([])
  const [profileEdit, setProfileEdit] = useState<Profile | null>(null)
  const [toast, notice] = useState('')
  const [reverse, setReverse] = useState(false)
  const [archiveFilter, setArchiveFilter] = useState('all')
  const [menu, setMenu] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [tool, setTool] = useState('')
  const [folder, setFolder] = useState('')
  const [bundle, setBundle] = useState('')
  const [bundleValues, setBundleValues] = useState<Record<string, string | string[]>>({})
  const [bundleBusy, setBundleBusy] = useState(false)
  const allTemplates = [...defaults, ...custom.filter((item) => !item.archived)]
  const templateFor = (id: string) =>
    custom.find((item) => item.id === id) ||
    allTemplates.find((item) => item.id === id) ||
    templates.find((item) => item.id === id) ||
    templates.find((item) => item.id === 'free')!
  const profile = profiles.find((item) => item.id === settings.profileId)
  const record = documents.find((item) => item.id === active)
  const visible = documents.filter((item) => !item.deleted).sort((a, b) => b.updated - a.updated)
  const drafts = visible.filter((item) => item.status === 'Черновик')
  const hydrate = async () => {
    const [records, savedProfiles, savedSettings, savedTemplates] = await Promise.all([
      db.documents.toArray(),
      db.profiles.toArray(),
      db.settings.get('app'),
      db.custom.toArray(),
    ])
    setDocuments(records)
    setProfiles(savedProfiles)
    setSettings(
      savedSettings
        ? {
            ...savedSettings,
            favorites: [
              ...new Set(
                savedSettings.favorites.map((id) =>
                  defaultFavoriteIds.includes(id)
                    ? ({
                        memo: 'structured-universal',
                        claim: 'structured-court',
                        'business-letter': 'structured-letter',
                      }[id] ?? id)
                    : id,
                ),
              ),
            ],
          }
        : baseSettings,
    )
    setCustom(savedTemplates)
    setReady(true)
  }
  useEffect(() => {
    void hydrate().catch(() => notice('Не удалось открыть локальное хранилище'))
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => notice(''), 3600)
    return () => clearTimeout(timer)
  }, [toast])
  const saveSettings = (next: Partial<Settings>) => {
    const updated = { ...settings, ...next }
    setSettings(updated)
    void db.settings.put(updated).catch(() => notice('Не удалось сохранить настройки'))
  }
  const toggleTemplate = (id: string) =>
    saveSettings({
      favorites: settings.favorites.includes(id)
        ? settings.favorites.filter((item) => item !== id)
        : [...settings.favorites, id],
    })
  const apply = async (next: DocumentRecord) => {
    setDocuments((items) => [next, ...items.filter((item) => item.id !== next.id)])
    await persistDocument(next)
  }
  const openAutomatic = () => {
    setSheet('automatic')
    void db.contacts
      .toArray()
      .then(setAutoContacts)
      .catch(() => notice('Не удалось открыть справочник'))
  }
  const open = (id: string) => {
    setActive(id)
    setSheet('')
    window.scrollTo(0, 0)
  }
  const create = async (template: Template) => {
    const item = newDocument(template, profile)
    try {
      await apply(item)
      open(item.id)
      navigator.vibrate?.(10)
    } catch {
      notice('Не удалось создать документ')
    }
  }
  const navigate = (next: Page) => {
    setActive('')
    setTool('')
    setPage(next)
    setCategory('')
    setQuery('')
    setSheet('')
    window.scrollTo(0, 0)
  }
  const showCategory = (value: string) => {
    navigate('catalog')
    setCategory(value)
  }
  const searchFor = (value: string) => {
    navigate('catalog')
    setQuery(value)
  }
  const docBody = (item: DocumentRecord) => documentContent(item, templateFor(item.templateId)).body
  const filterText = (text: string) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((part) => text.toLowerCase().includes(part))
  const filtered = allTemplates.filter(
    (item) =>
      (!category || item.category === category) &&
      filterText(`${item.name} ${item.description} ${item.category}`),
  )
  const folderItems = documents
    .filter((item) =>
      archiveFilter === 'trash'
        ? item.deleted
        : !item.deleted && (archiveFilter !== 'favorites' || item.favorite),
    )
    .filter(
      (item) =>
        (!folder || item.folder === folder) &&
        (!category || item.category === category) &&
        (!statusFilter || item.status === statusFilter) &&
        filterText(`${item.title} ${docBody(item)} ${Object.values(item.values).join(' ')}`),
    )
    .sort((a, b) => (reverse ? a.updated - b.updated : b.updated - a.updated))
  const order = settings.order || sections
  const moved = (index: number, amount: number) => {
    const next = [...order]
    ;[next[index], next[index + amount]] = [next[index + amount], next[index]]
    saveSettings({ order: next })
  }
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault()
    if (!profileEdit?.name.trim()) {
      notice('Введите имя профиля')
      return
    }
    try {
      await db.profiles.put(profileEdit)
      setProfiles((items) => [...items.filter((item) => item.id !== profileEdit.id), profileEdit])
      if (!profile) saveSettings({ profileId: profileEdit.id })
      setProfileEdit(null)
      notice('Профиль сохранён')
    } catch {
      notice('Не удалось сохранить профиль')
    }
  }
  const updateDocument = async (item: DocumentRecord, patch: Partial<DocumentRecord>) => {
    try {
      await apply({ ...item, ...patch, updated: Date.now() })
      setMenu('')
    } catch {
      notice('Не удалось обновить документ')
    }
  }
  const heading = (title: string, link?: ReactNode) => (
    <div className="section-heading">
      <h2>{title}</h2>
      {link}
    </div>
  )
  const cards = (items: Template[]) => (
    <div className="template-grid">
      {items.map((item) => (
        <TemplateCard
          key={item.id}
          item={item}
          saved={settings.favorites.includes(item.id)}
          onStar={() => toggleTemplate(item.id)}
          onOpen={() => void create(item)}
        />
      ))}
    </div>
  )
  const rows = (items: DocumentRecord[], empty: string) => (
    <div className="document-list">
      {items.length === 0 ? (
        <Empty
          title={empty}
          description="Новые документы автоматически сохраняются на этом устройстве."
          action={
            <button className="secondary small" onClick={() => setSheet('create')}>
              <Plus size={17} /> Создать
            </button>
          }
        />
      ) : (
        items.map((item) => (
          <article className="document-row" key={item.id}>
            <CategoryIcon category={item.category} />
            <button
              className="document-name"
              onClick={() => (item.deleted ? setMenu(item.id) : open(item.id))}
            >
              <strong>
                {item.color && <i className="color-dot" style={{ backgroundColor: item.color }} />}
                {item.title || 'Документ без названия'}
              </strong>
              <span>
                {item.category} · {dateFormat.format(item.updated)}
              </span>
            </button>
            <span className={`status ${item.status === 'Черновик' ? 'draft' : ''}`}>{item.status}</span>
            <IconButton label={`Действия: ${item.title}`} onClick={() => setMenu(item.id)}>
              <Menu size={18} />
            </IconButton>
          </article>
        ))
      )}
    </div>
  )
  const menus = documents.find((item) => item.id === menu)
  const parts: Record<string, ReactNode> = {
    [sections[0]]: (
      <>
        {heading(
          sections[0],
          <button className="plain" onClick={() => navigate('catalog')}>
            Все шаблоны <ArrowRight size={17} />
          </button>,
        )}
        {allTemplates.some((item) => settings.favorites.includes(item.id)) ? (
          cards(allTemplates.filter((item) => settings.favorites.includes(item.id)))
        ) : (
          <Empty title="Нет избранных шаблонов" description="Закрепляйте нужные шаблоны в каталоге." />
        )}
      </>
    ),
    [sections[1]]: (
      <>
        {heading(sections[1])}
        <div className="category-grid">
          {categories.map((item) => (
            <button className="category-card" key={item} onClick={() => showCategory(item)}>
              <CategoryIcon category={item} />
              <strong>{item}</strong>
              <span>{allTemplates.filter((template) => template.category === item).length} шаблонов</span>
            </button>
          ))}
        </div>
      </>
    ),
    [sections[2]]: (
      <>
        {heading(
          sections[2],
          <button className="plain" onClick={() => navigate('archive')}>
            В архив <ArrowRight size={17} />
          </button>,
        )}
        {rows(visible.slice(0, 4), 'Документов пока нет')}
      </>
    ),
    [sections[3]]: (
      <>
        {heading(sections[3])}
        {rows(drafts.slice(0, 4), 'Черновиков пока нет')}
      </>
    ),
    [sections[4]]: (
      <>
        {heading(sections[4])}
        <div className="stat-grid">
          {[
            [visible.length, 'Документов'],
            [drafts.length, 'Черновиков'],
            [visible.filter((item) => item.status === 'Готов').length, 'Готово'],
          ].map(([count, label]) => (
            <div className="panel stat" key={label}>
              <strong>{count}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </>
    ),
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('home')}>
          <span className="brand-icon">
            <FileText size={25} />
          </span>
          <span>
            <strong>Документум</strong>
            <small>Рабочее пространство</small>
          </span>
        </button>
        <button className="primary side-create" disabled={!ready} onClick={() => setSheet('create')}>
          <Plus size={21} /> Создать документ
        </button>
        <div className="side-label">ПРОСТРАНСТВО</div>
        <nav>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              className={page === id && !active ? 'nav-item selected' : 'nav-item'}
              key={id}
              onClick={() => navigate(id)}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span>
              <ShieldCheck size={19} />
            </span>
            <div>
              <strong>Локальное хранилище</strong>
              <small>Данные на вашем устройстве</small>
            </div>
          </div>
          <button className="footer-profile" onClick={() => navigate('profile')}>
            <span className="avatar">
              {profile?.name.trim().slice(0, 1).toUpperCase() || <UserRound size={18} />}
            </span>
            <span>
              <strong>{profile?.name || 'Мой профиль'}</strong>
              <small>{profile?.role || 'Личное пространство'}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <span className="mobile-brand">
              <FileText size={20} /> Документум
            </span>
            <span className="desktop-crumb">Рабочее пространство</span>
            <ChevronRight size={14} className="desktop-crumb" />
            <strong className="desktop-crumb">
              {active ? 'Документ' : navItems.find((item) => item.id === page)?.label}
            </strong>
          </div>
          <div className="top-actions">
            <IconButton label="Внешний вид" onClick={() => setSheet('theme')}>
              {settings.theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </IconButton>
            <button className="avatar" aria-label="Профиль" onClick={() => navigate('profile')}>
              {profile?.name.trim().slice(0, 1).toUpperCase() || <UserRound size={18} />}
            </button>
          </div>
        </header>
        <main className="main-content">
          {!ready ? (
            <Empty title="Открываем рабочее пространство" description="Подключаем локальное хранилище." />
          ) : record ? (
            <Editor
              key={record.id}
              record={record}
              template={templateFor(record.templateId)}
              reloadTemplates={() => db.custom.toArray().then(setCustom)}
              phrases={settings.phrases ?? emptyPhraseLibrary}
              changePhrases={(phrases) => saveSettings({ phrases })}
              rememberLayout={(layout) =>
                saveSettings({ autoDefaults: { ...settings.autoDefaults, layout } })
              }
              apply={apply}
              close={() => {
                setActive('')
                window.scrollTo(0, 0)
              }}
              notice={notice}
            />
          ) : tool ? (
            <>
              <button className="plain back" onClick={() => setTool('')}>
                <ArrowLeft size={17} /> Назад
              </button>
              <div className="page-head">
                <div>
                  <h1>{tool}</h1>
                </div>
              </div>
              {tool === 'Защита данных' ? (
                <VaultSettings security={security} notice={notice} />
              ) : tool === 'Сроки' ? (
                <Calendar items={visible} open={open} />
              ) : tool === 'Конструктор шаблонов' ? (
                <TemplateTools items={allTemplates} reload={hydrate} notice={notice} />
              ) : tool === 'Справочник' ? (
                <Contacts notice={notice} />
              ) : tool === 'Законодательство' ? (
                <Legislation notice={notice} />
              ) : tool === 'ИИ-помощник' ? (
                <Assistant />
              ) : (
                <Calculator />
              )}
            </>
          ) : (
            <>
              {page === 'home' && (
                <>
                  <div className="page-head home-head">
                    <div>
                      <p className="eyebrow">
                        <CalendarDays size={15} /> {dateFormat.format(new Date())}
                      </p>
                      <h1>
                        {profile ? 'Здравствуйте, ' + profile.name.split(/\s+/)[0] + '!' : 'Ваши документы'}
                      </h1>
                      <p>Создавайте, оформляйте и храните документы в одном месте.</p>
                    </div>
                    <button className="secondary dashboard-settings" onClick={() => setSheet('dashboard')}>
                      <Settings2 size={18} /> <span>Настроить</span>
                    </button>
                  </div>
                  <section className="hero">
                    <div className="hero-content">
                      <span className="hero-tag">
                        <Sparkles size={14} /> КОНСТРУКТОР ДОКУМЕНТОВ
                      </span>
                      <h2>
                        От идеи
                        <br />
                        до документа
                      </h2>
                      <p>
                        Выберите шаблон, заполните реквизиты
                        <br className="desktop-break" /> и скачайте готовый файл в Word или PDF.
                      </p>
                      <button className="hero-button" onClick={openAutomatic}>
                        <Plus size={20} /> Составить автоматически <ArrowRight size={17} />
                      </button>
                    </div>
                    <div className="hero-art" aria-hidden="true">
                      <div className="orbit orbit-a" />
                      <div className="orbit orbit-b" />
                      <span className="hero-spark one">✦</span>
                      <span className="hero-spark two">✧</span>
                      <div className="art-page art-back" />
                      <div className="art-page art-front">
                        <div className="art-icon">
                          <FileText size={29} />
                        </div>
                        <div className="art-line wide" />
                        <div className="art-line" />
                        <div className="art-line medium" />
                        <div className="art-line short" />
                        <div className="art-sign" />
                      </div>
                      <div className="art-check">
                        <Check size={31} strokeWidth={2.7} />
                      </div>
                    </div>
                  </section>
                  <form
                    className="search home-search"
                    onSubmit={(event) => {
                      event.preventDefault()
                      searchFor(query)
                    }}
                  >
                    <Search size={21} />
                    <input
                      aria-label="Поиск шаблонов"
                      placeholder="Найти шаблон документа…"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    <button className="secondary small" type="submit">
                      Найти <ArrowRight size={16} />
                    </button>
                  </form>
                  {order
                    .filter((title) => parts[title])
                    .map((title) => (
                      <section className="home-section" key={title}>
                        {parts[title]}
                      </section>
                    ))}
                </>
              )}
              {page === 'catalog' && (
                <>
                  <div className="page-head">
                    <div>
                      <p className="eyebrow">
                        <LayoutGrid size={15} /> Библиотека документов
                      </p>
                      <h1>Шаблоны</h1>
                      <p>Выберите документ и заполните нужные поля.</p>
                    </div>
                    <button className="secondary" onClick={() => setTool('Конструктор шаблонов')}>
                      <Settings2 size={17} /> Конструктор
                    </button>
                  </div>
                  <label className="search">
                    <Search size={21} />
                    <input
                      aria-label="Поиск шаблонов"
                      placeholder="Поиск по названию или описанию"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <div className="filter-row">
                    {['', ...categories].map((item) => (
                      <button
                        className={category === item ? 'chip selected' : 'chip'}
                        key={item}
                        onClick={() => setCategory(item)}
                      >
                        {item || 'Все шаблоны'}
                      </button>
                    ))}
                  </div>
                  {filtered.length ? (
                    cards(filtered)
                  ) : (
                    <Empty
                      title="Шаблоны не найдены"
                      description="Измените запрос или выберите другую категорию."
                    />
                  )}
                </>
              )}
              {page === 'archive' && (
                <>
                  <div className="page-head">
                    <div>
                      <p className="eyebrow">
                        <Archive size={15} /> Локальное хранилище
                      </p>
                      <h1>Архив</h1>
                      <p>Документы и черновики на этом устройстве.</p>
                    </div>
                    <div className="button-row">
                      <button className="secondary" onClick={() => setTool('Сроки')}>
                        <CalendarDays size={17} /> Сроки
                      </button>
                      <button className="primary" onClick={() => setSheet('create')}>
                        <Plus size={19} /> Создать
                      </button>
                    </div>
                  </div>
                  <label className="search">
                    <Search size={21} />
                    <input
                      aria-label="Поиск документов"
                      placeholder="Название, текст, ФИО или номер"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <div className="filter-row">
                    {[
                      ['all', 'Все'],
                      ['favorites', 'Избранное'],
                      ['trash', 'Корзина'],
                    ].map(([value, label]) => (
                      <button
                        className={archiveFilter === value ? 'chip selected' : 'chip'}
                        key={value}
                        onClick={() => setArchiveFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                    <select
                      aria-label="Категория"
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                    >
                      <option value="">Все категории</option>
                      {categories.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Фильтр по статусу"
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option value="">Все статусы</option>
                      {statuses.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                    <IconButton
                      label={reverse ? 'Сначала новые' : 'Сначала старые'}
                      onClick={() => setReverse(!reverse)}
                    >
                      {reverse ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
                    </IconButton>
                  </div>
                  <div className="button-row">
                    <select
                      aria-label="Папка"
                      value={folder}
                      onChange={(event) => setFolder(event.target.value)}
                    >
                      <option value="">Все папки</option>
                      {settings.folders?.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                    <button
                      className="plain"
                      onClick={() => {
                        const name = prompt('Название папки')?.trim()
                        if (name && !settings.folders?.includes(name))
                          saveSettings({ folders: [...(settings.folders || []), name] })
                      }}
                    >
                      <Plus size={16} /> Папка
                    </button>
                  </div>
                  {rows(folderItems, archiveFilter === 'trash' ? 'Корзина пуста' : 'Документы не найдены')}
                </>
              )}
              {page === 'profile' && (
                <>
                  <div className="page-head">
                    <div>
                      <p className="eyebrow">
                        <UserRound size={15} /> Рабочие реквизиты
                      </p>
                      <h1>Профиль</h1>
                      <p>Выбранный профиль заполняет реквизиты отправителя.</p>
                    </div>
                    <button
                      className="primary"
                      onClick={() => setProfileEdit({ ...initialProfile, id: crypto.randomUUID() })}
                    >
                      <Plus size={19} /> Добавить профиль
                    </button>
                  </div>
                  <section className="profile-section">
                    {heading('Мои профили')}
                    {profiles.length ? (
                      profiles.map((item) => (
                        <div className="document-row" key={item.id}>
                          <span className="avatar">{item.name.slice(0, 1).toUpperCase()}</span>
                          <button className="document-name" onClick={() => setProfileEdit(item)}>
                            <strong>{item.name}</strong>
                            <span>{item.role}</span>
                          </button>
                          <button
                            className={settings.profileId === item.id ? 'chip selected' : 'chip'}
                            onClick={() => saveSettings({ profileId: item.id })}
                          >
                            {settings.profileId === item.id ? 'Активный' : 'Выбрать'}
                          </button>
                        </div>
                      ))
                    ) : (
                      <Empty
                        title="Профилей пока нет"
                        description="Добавьте реквизиты, которые часто используете в документах."
                      />
                    )}
                  </section>
                  <section className="profile-section">
                    {heading('Инструменты')}
                    <div className="panel sheet-list">
                      {[
                        'Справочник',
                        'Законодательство',
                        'Калькуляторы',
                        'Конструктор шаблонов',
                        'Сроки',
                        'Защита данных',
                        ...(assistantEnabled ? ['ИИ-помощник'] : []),
                      ].map((label) => (
                        <button key={label} onClick={() => setTool(label)}>
                          <ChevronRight size={16} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>
                  <section className="profile-section">
                    {heading('Настройки')}
                    <div className="panel sheet-list">
                      <UpdateSettings />
                      <button onClick={() => setSheet('theme')}>
                        <Sun size={19} /> Внешний вид <ChevronRight size={16} />
                      </button>
                      <button
                        onClick={() =>
                          void backup().then(
                            (result) =>
                              download(
                                new Blob([result], { type: 'application/json' }),
                                'documentum-backup.json',
                              ),
                            () => notice('Не удалось создать резервную копию'),
                          )
                        }
                      >
                        <Download size={19} /> Скачать резервную копию
                      </button>
                      <button
                        onClick={() => {
                          const password = prompt('Пароль для шифрованной копии (от 8 символов)')
                          if (password === null) return
                          if (password.length < 8) {
                            notice('Нужно не менее 8 символов')
                            return
                          }
                          void backup()
                            .then((raw) => encryptedBackup(raw, password))
                            .then((result) =>
                              download(
                                new Blob([result], { type: 'application/json' }),
                                'documentum-encrypted.json',
                              ),
                            )
                            .catch(() => notice('Не удалось создать шифрованную копию'))
                        }}
                      >
                        <ShieldCheck size={19} /> Скачать шифрованную копию
                      </button>
                      <label className="file-action">
                        <FilePlus2 size={19} /> Восстановить из резервной копии{' '}
                        <input
                          type="file"
                          accept=".json,application/json"
                          onChange={(event) => {
                            const file = event.target.files?.[0]
                            event.target.value = ''
                            if (file && confirm('Заменить все локальные данные резервной копией?'))
                              void file
                                .text()
                                .then(async (raw) => {
                                  if (JSON.parse(raw)?.format !== 'documentum-encrypted') return raw
                                  const password = prompt('Пароль резервной копии')
                                  if (password === null) throw new Error('Восстановление отменено')
                                  return decryptBackup(raw, password)
                                })
                                .then(restore)
                                .then(() => discardDocumentWrites())
                                .then(hydrate)
                                .then(() => notice('Резервная копия восстановлена'))
                                .catch((error) =>
                                  notice(
                                    error instanceof SyntaxError
                                      ? 'Файл резервной копии повреждён'
                                      : error.message,
                                  ),
                                )
                          }}
                        />
                      </label>
                      <button
                        className="danger"
                        onClick={() => {
                          if (confirm('Безвозвратно удалить все документы, профили и настройки?'))
                            void clearData()
                              .then(() => discardDocumentWrites())
                              .then(hydrate)
                              .then(() => notice('Локальные данные удалены'))
                              .catch(() => notice('Не удалось удалить данные'))
                        }}
                      >
                        <Trash2 size={19} /> Удалить все данные
                      </button>
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Основная навигация">
        {navItems.slice(0, 2).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={page === id && !active ? 'selected' : ''}
            onClick={() => navigate(id)}
          >
            <Icon size={21} />
            {label}
          </button>
        ))}
        <button className="mobile-create" disabled={!ready} onClick={() => setSheet('create')}>
          <span>
            <Plus size={24} />
          </span>
          Создать
        </button>
        {navItems.slice(2).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={page === id && !active ? 'selected' : ''}
            onClick={() => navigate(id)}
          >
            <Icon size={21} />
            {label}
          </button>
        ))}
      </nav>
      {sheet === 'automatic' && (
        <Sheet title="Автоматическое составление" onClose={() => setSheet('')}>
          <AutomaticComposer
            profile={profile}
            contacts={autoContacts}
            savedEvent={settings.eventCard}
            defaults={settings.autoDefaults}
            saveEvent={(eventCard) => saveSettings({ eventCard })}
            remember={(defaults) =>
              saveSettings({ autoDefaults: { ...settings.autoDefaults, ...defaults } })
            }
            notice={notice}
            save={async (records) => {
              await db.transaction('rw', db.documents, () => db.documents.bulkAdd(records))
              setDocuments((current) => [...records, ...current])
              if (records.length === 1) open(records[0].id)
              else {
                navigate('archive')
                setArchiveFilter('all')
                notice(`Сохранено документов: ${records.length}`)
              }
            }}
          />
        </Sheet>
      )}
      {sheet === 'create' && (
        <Sheet title="Создать документ" onClose={() => setSheet('')}>
          <div className="sheet-list">
            <button onClick={openAutomatic}>
              <Plus size={20} />
              <span>
                <strong>Составить автоматически</strong>
                <small>Цель, мероприятие и необходимые действия</small>
              </span>
              <ChevronRight size={17} />
            </button>

            {defaults.slice(0, 3).map((item) => {
              const id = item.id
              return (
                <button key={id} onClick={() => void create(item)}>
                  <CategoryIcon category={item.category} />
                  <span>
                    <strong>{item.name}</strong>
                    <small>{item.description}</small>
                  </span>
                  <ChevronRight size={17} />
                </button>
              )
            })}
            <button onClick={() => navigate('catalog')}>
              <LayoutGrid size={20} /> Открыть каталог <ArrowRight size={17} />
            </button>
            <button
              onClick={() => {
                setBundle('')
                setBundleValues({})
                setSheet('bundle')
              }}
            >
              <Archive size={20} /> Создать комплект <ArrowRight size={17} />
            </button>
          </div>
        </Sheet>
      )}
      {sheet === 'bundle' && (
        <Sheet title="Создать комплект" onClose={() => setSheet('')}>
          <label className="field">
            <span>Комплект</span>
            <select
              value={bundle}
              onChange={(event) => {
                setBundle(event.target.value)
                setBundleValues({})
              }}
            >
              <option value="">Выберите комплект</option>
              {bundles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          {bundle &&
            (() => {
              const definition = bundles.find((item) => item.id === bundle)!
              const members = definition.templates.map(templateFor)
              const fields = bundleForm(members)
              return (
                <>
                  <p className="muted tool-hint">{members.map((item) => item.name).join(' · ')}</p>
                  {fields.map((field) => (
                    <FieldInput
                      key={field.id}
                      field={{ ...field, required: false }}
                      value={bundleValues[field.id]}
                      update={(value) => setBundleValues({ ...bundleValues, [field.id]: value })}
                    />
                  ))}
                  <button
                    className="primary"
                    disabled={bundleBusy}
                    onClick={() => {
                      setBundleBusy(true)
                      const id = crypto.randomUUID()
                      const items = members.map((template) => {
                        const item = newDocument(template, profile)
                        return {
                          ...item,
                          bundle: id,
                          values: { ...item.values, ...mappedValues(template, bundleValues) },
                        }
                      })
                      void db
                        .transaction('rw', db.documents, () => db.documents.bulkAdd(items))
                        .then(hydrate)
                        .then(() => {
                          navigate('archive')
                          notice('Комплект сохранён в архиве')
                        })
                        .catch(() => notice('Не удалось создать комплект'))
                        .finally(() => setBundleBusy(false))
                    }}
                  >
                    Сохранить комплект черновиков
                  </button>
                </>
              )
            })()}
        </Sheet>
      )}
      {sheet === 'theme' && (
        <Sheet title="Внешний вид" onClose={() => setSheet('')}>
          <div className="sheet-list">
            {(
              [
                ['system', 'Системная', CircleHelp],
                ['light', 'Светлая', Sun],
                ['dark', 'Тёмная', Moon],
              ] as const
            ).map(([theme, label, Icon]) => (
              <button
                key={theme}
                onClick={() => {
                  saveSettings({ theme })
                  setSheet('')
                }}
              >
                <Icon size={20} />
                {label}
                {settings.theme === theme && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'dashboard' && (
        <Sheet title="Порядок разделов" onClose={() => setSheet('')}>
          <div className="sheet-list">
            {order.map((title, index) => (
              <div className="order-row" key={title}>
                <span>{title}</span>
                {index > 0 && (
                  <IconButton label={`Выше: ${title}`} onClick={() => moved(index, -1)}>
                    <ArrowUp size={17} />
                  </IconButton>
                )}
                {index < order.length - 1 && (
                  <IconButton label={`Ниже: ${title}`} onClick={() => moved(index, 1)}>
                    <ArrowDown size={17} />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {profileEdit && (
        <Sheet title="Реквизиты профиля" onClose={() => setProfileEdit(null)}>
          <form onSubmit={saveProfile} className="profile-form">
            <label className="field">
              <span>Тип профиля</span>
              <select
                value={profileEdit.role}
                onChange={(event) => setProfileEdit({ ...profileEdit, role: event.target.value })}
              >
                {[
                  'Физическое лицо',
                  'Студент',
                  'Председатель студенческого совета',
                  'Сотрудник организации',
                  'Представитель организации',
                  'Пользовательский профиль',
                ].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            {(
              [
                ['name', 'ФИО'],
                ['position', 'Должность'],
                ['organization', 'Организация'],
                ['address', 'Адрес'],
                ['phone', 'Телефон'],
                ['email', 'Электронная почта'],
                ['extra', 'Дополнительные реквизиты'],
              ] as const
            ).map(([key, label]) => (
              <label className="field" key={key}>
                <span>{label}</span>
                <input
                  required={key === 'name'}
                  type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
                  value={profileEdit[key]}
                  onChange={(event) => setProfileEdit({ ...profileEdit, [key]: event.target.value })}
                />
              </label>
            ))}
            <div className="button-row">
              <button className="primary" type="submit">
                Сохранить профиль
              </button>
              {profiles.some((item) => item.id === profileEdit.id) && (
                <button
                  className="secondary danger"
                  type="button"
                  onClick={() => {
                    if (confirm('Удалить этот профиль?'))
                      void db.profiles
                        .delete(profileEdit.id)
                        .then(() => {
                          setProfiles((items) => items.filter((item) => item.id !== profileEdit.id))
                          if (settings.profileId === profileEdit.id) saveSettings({ profileId: undefined })
                          setProfileEdit(null)
                        })
                        .catch(() => notice('Не удалось удалить профиль'))
                  }}
                >
                  Удалить
                </button>
              )}
            </div>
          </form>
        </Sheet>
      )}
      {menus && (
        <Sheet title={menus.title || 'Документ'} onClose={() => setMenu('')}>
          <div className="sheet-list">
            {menus.deleted ? (
              <>
                <button onClick={() => void updateDocument(menus, { deleted: false })}>
                  <Archive size={18} /> Восстановить
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm('Удалить документ без возможности восстановления?'))
                      void db.documents
                        .delete(menus.id)
                        .then(() => discardDocumentWrites(menus.id))
                        .then(() => {
                          setDocuments((items) => items.filter((item) => item.id !== menus.id))
                          setMenu('')
                        })
                        .catch(() => notice('Не удалось удалить документ'))
                  }}
                >
                  <Trash2 size={18} /> Удалить безвозвратно
                </button>
              </>
            ) : (
              <>
                {menus.bundle && (
                  <button
                    onClick={() =>
                      void downloadBundle(
                        visible.filter((item) => item.bundle === menus.bundle),
                        templateFor,
                      ).catch(() => notice('Не удалось скачать комплект'))
                    }
                  >
                    <Download size={18} /> Скачать комплект ZIP
                  </button>
                )}
                <label className="field">
                  <span>Папка документа</span>
                  <select
                    value={menus.folder || ''}
                    onChange={(event) => void updateDocument(menus, { folder: event.target.value })}
                  >
                    <option value="">Без папки</option>
                    {settings.folders?.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <div className="color-row">
                  <span>Цветовая метка</span>
                  {['#6454ed', '#308d75', '#d28036', '#d55576', ''].map((color, index) => (
                    <button
                      type="button"
                      className="color-choice"
                      aria-label={['Фиолетовая', 'Зелёная', 'Оранжевая', 'Розовая', 'Без метки'][index]}
                      key={color}
                      style={{ backgroundColor: color || 'var(--bg)' }}
                      onClick={() => void updateDocument(menus, { color })}
                    />
                  ))}
                </div>
                <button onClick={() => void updateDocument(menus, { favorite: !menus.favorite })}>
                  <Star size={18} />
                  {menus.favorite ? 'Убрать из избранного' : 'В избранное'}
                </button>
                <button
                  onClick={() =>
                    void apply({
                      ...menus,
                      id: crypto.randomUUID(),
                      title: `${menus.title} (копия)`,
                      created: Date.now(),
                      updated: Date.now(),
                      status: 'Черновик',
                      values: { ...menus.values, number: '' },
                    })
                      .then(() => {
                        setMenu('')
                        notice('Копия создана')
                      })
                      .catch(() => notice('Не удалось создать копию'))
                  }
                >
                  <Copy size={18} /> Дублировать
                </button>
                <button className="danger" onClick={() => void updateDocument(menus, { deleted: true })}>
                  <Trash2 size={18} /> Переместить в корзину
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <IconButton label="Скрыть уведомление" onClick={() => notice('')}>
            <X size={16} />
          </IconButton>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <UpdateNotice>
    <SecurityGate>{(security) => <App security={security} />}</SecurityGate>
  </UpdateNotice>,
)
