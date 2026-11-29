import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus, Star, Trash2 } from 'lucide-react'
import {
  categories,
  templateIcons,
  type Category,
  type TemplateIcon,
  type Field,
  type Template,
} from './catalog'
import { inspectWord } from './docx-template'
import { download, filename } from './export'
import { db, today, validCustomTemplate, type Contact, type DocumentRecord, type Law } from './store'
import { deadlines, exportCalendar } from './workflow'

type Notice = (message: string) => void
export const contactTypes = [
  'Физическое лицо',
  'Сотрудник',
  'Студент',
  'Организация',
  'Государственный орган',
  'Контрагент',
  'Адресат',
  'Должность',
  'Мероприятие',
]
const lawTypes = [
  'Конституция РФ',
  'ГК РФ',
  'ГПК РФ',
  'УК РФ',
  'УПК РФ',
  'КоАП РФ',
  'КАС РФ',
  'АПК РФ',
  'ТК РФ',
  'Закон о защите прав потребителей',
  'Федеральный закон «О полиции»',
  'Федеральный закон № 59-ФЗ',
  'Другие акты',
]
const emptyTemplate = (): Template => ({
  id: crypto.randomUUID(),
  name: '',
  description: '',
  category: categories[0],
  fields: [],
  pattern: '',
})
async function retainTemplate(item: Template) {
  const records = (await db.documents.toArray()).filter((record) => record.templateId === item.id)
  if (!records.length) return
  const id = crypto.randomUUID()
  await db.custom.put({ ...item, id, archived: true })
  await db.documents.bulkPut(records.map((record) => ({ ...record, templateId: id })))
}
const report = (promise: Promise<unknown>, notice: Notice) =>
  void promise.catch((error) =>
    notice(error instanceof Error ? error.message : 'Не удалось выполнить действие'),
  )
export function TemplateTools({
  items,
  reload,
  notice,
}: {
  items: Template[]
  reload: () => Promise<void>
  notice: Notice
}) {
  const [editing, setEditing] = useState<Template | null>(null)
  const [selected, setSelected] = useState(items[0]?.id || '')
  const custom = items.filter((item) => item.pattern !== undefined)
  const alter = (patch: Partial<Template>) =>
    setEditing((current) => (current ? { ...current, ...patch } : null))
  const read = async (file: File) => {
    if (file.size > 10_000_000) throw new Error('Выберите файл до 10 МБ')
    if (file.name.toLowerCase().endsWith('.docx')) {
      const data = await inspectWord(await file.arrayBuffer())
      setEditing({
        ...emptyTemplate(),
        name: file.name.replace(/\.docx$/i, ''),
        pattern: data.pattern,
        sourceDocx: data.sourceDocx,
        fields: data.fields.map((id) => ({ id, label: id })),
      })
    } else {
      const data: unknown = JSON.parse(await file.text())
      if (!validCustomTemplate(data) || data.sourceDocx)
        throw new Error('Файл шаблона повреждён или имеет неизвестный формат')
      setEditing({ ...data, id: crypto.randomUUID(), archived: false })
    }
  }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!editing?.name.trim() || (!editing.structure && !editing.pattern?.trim())) {
      notice('Заполните название и текст шаблона')
      return
    }
    const ids = editing.fields.map((field) => field.id.trim())
    if (ids.some((id) => !id || /[{}#/]/.test(id)) || new Set(ids).size !== ids.length) {
      notice('Для каждого поля нужна уникальная переменная без скобок, # и /')
      return
    }
    await db.transaction('rw', db.custom, db.documents, async () => {
      const previous = await db.custom.get(editing.id)
      if (previous) await retainTemplate(previous)
      await db.custom.put({
        ...editing,
        fields: editing.fields.map((field, index) => ({ ...field, id: ids[index] })),
      })
    })
    await reload()
    setEditing(null)
    notice('Шаблон сохранён')
  }
  return (
    <>
      <div className="button-row">
        <button className="primary" onClick={() => setEditing(emptyTemplate())}>
          <Plus size={18} /> Новый шаблон
        </button>
        <label className="secondary file-action">
          <Download size={17} /> Импорт DOCX / JSON
          <input
            type="file"
            accept=".docx,.json"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) report(read(file), notice)
            }}
          />
        </label>
      </div>
      <div className="panel copy-template">
        <label className="field">
          <span>Шаблон для копирования</span>
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="secondary"
          onClick={() => {
            const item = items.find((item) => item.id === selected)
            if (item)
              setEditing({
                ...item,
                id: crypto.randomUUID(),
                name: item.name + ' (копия)',
                pattern:
                  item.pattern ??
                  [
                    item.project ? 'ПРОЕКТ\n' : '',
                    item.name,
                    ...item.fields.map(
                      (field) =>
                        `{{#${field.id}}}\n${field.label}\n${field.type === 'repeat' ? '{{.}}' : `{{${field.id}}}`}\n{{/${field.id}}}`,
                    ),
                  ].join('\n'),
              })
          }}
        >
          Копировать
        </button>
      </div>
      {editing && (
        <form className="panel tool-form" onSubmit={(event) => report(save(event), notice)}>
          <label className="field">
            <span>Название шаблона</span>
            <input
              required
              value={editing.name}
              onChange={(event) => alter({ name: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Категория</span>
            <select
              value={editing.category}
              onChange={(event) => alter({ category: event.target.value as Category })}
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Иконка</span>
            <select
              value={editing.icon || ''}
              onChange={(event) => alter({ icon: (event.target.value as TemplateIcon) || undefined })}
            >
              <option value="">По категории</option>
              {templateIcons.map((icon) => (
                <option key={icon}>{icon}</option>
              ))}
            </select>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={!!editing.project}
              onChange={(event) => alter({ project: event.target.checked })}
            />{' '}
            Отметка «ПРОЕКТ»
          </label>
          <label className="field">
            <span>Описание</span>
            <input
              value={editing.description}
              onChange={(event) => alter({ description: event.target.value })}
            />
          </label>
          {editing.sourceDocx && (
            <p className="inline-note">
              Word сохраняет оформление исходного файла при подстановке переменных в основном тексте,
              таблицах и колонтитулах. Предпросмотр и PDF используют упрощённый текст. Изменение структуры
              текста отключает экспорт на основе исходного Word.
            </p>
          )}
          {editing.structure && (
            <p className="inline-note">
              Чтобы изменить блоки, создайте документ по этому шаблону, настройте его структуру и сохраните
              как шаблон.
            </p>
          )}
          {!editing.structure && (
            <>
              <label className="field">
                <span>Текст шаблона</span>
                <textarea
                  rows={8}
                  value={editing.pattern}
                  onChange={(event) =>
                    alter({
                      pattern: event.target.value,
                      sourceDocx: undefined,
                      initialRich: undefined,
                      legacyTemplateId: undefined,
                    })
                  }
                />
              </label>
              <p className="muted tool-hint">
                {
                  '{{ФИО}} вставляет значение. {{#ФИО}}…{{/ФИО}} показывает блок при заполнении. Для списка используйте {{.}} внутри блока.'
                }
              </p>
              {editing.fields.map((field, index) => {
                const change = (patch: Partial<Field>) =>
                  alter({
                    fields: editing.fields.map((item, position) =>
                      position === index ? { ...item, ...patch } : item,
                    ),
                  })
                return (
                  <div className="panel template-field" key={index}>
                    <label className="field">
                      <span>Переменная</span>
                      <input
                        required
                        value={field.id}
                        onChange={(event) => change({ id: event.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>Подпись поля</span>
                      <input
                        required
                        value={field.label}
                        onChange={(event) => change({ label: event.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>Тип</span>
                      <select
                        value={field.type || 'text'}
                        onChange={(event) => change({ type: event.target.value as Field['type'] })}
                      >
                        <option value="text">Строка</option>
                        <option value="long">Длинный текст</option>
                        <option value="date">Дата</option>
                        <option value="repeat">Список</option>
                      </select>
                    </label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={!!field.required}
                        onChange={(event) => change({ required: event.target.checked })}
                      />{' '}
                      Обязательное
                    </label>
                    <button
                      type="button"
                      className="icon-button danger"
                      aria-label="Удалить поле"
                      onClick={() =>
                        alter({ fields: editing.fields.filter((_, position) => position !== index) })
                      }
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                )
              })}
            </>
          )}
          <div className="button-row">
            {!editing.structure && (
              <button
                type="button"
                className="secondary"
                onClick={() => alter({ fields: [...editing.fields, { id: '', label: '' }] })}
              >
                <Plus size={17} /> Поле
              </button>
            )}
            <button type="submit" className="primary">
              Сохранить шаблон
            </button>
            <button type="button" className="plain" onClick={() => setEditing(null)}>
              Отмена
            </button>
          </div>
        </form>
      )}
      <div className="document-list">
        {custom.map((item) => (
          <div className="document-row" key={item.id}>
            <button className="document-name" onClick={() => setEditing(item)}>
              <strong>{item.name}</strong>
              <span>{item.category}</span>
            </button>
            <button
              className="icon-button"
              aria-label="Скачать шаблон JSON"
              title={
                item.sourceDocx ? 'Экспорт структуры без исходного оформления Word' : 'Скачать шаблон JSON'
              }
              onClick={() =>
                download(
                  new Blob([JSON.stringify({ ...item, sourceDocx: undefined }, null, 2)], {
                    type: 'application/json',
                  }),
                  filename(item.name) + '.json',
                )
              }
            >
              <Download size={18} />
            </button>
            <button
              className="icon-button danger"
              aria-label="Удалить шаблон"
              onClick={() => {
                if (confirm('Удалить шаблон?'))
                  report(
                    db
                      .transaction('rw', db.custom, db.documents, async () => {
                        await retainTemplate(item)
                        await db.custom.delete(item.id)
                      })
                      .then(reload),
                    notice,
                  )
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
const emptyContact = (): Contact => ({
  id: crypto.randomUUID(),
  name: '',
  type: contactTypes[0],
  organization: '',
  address: '',
  details: '',
})
export function Contacts({ notice }: { notice: Notice }) {
  const [items, setItems] = useState<Contact[]>([])
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [edit, setEdit] = useState<Contact | null>(null)
  const reload = () => db.contacts.toArray().then(setItems)
  useEffect(() => {
    report(reload(), notice)
  }, [])
  const filtered = items.filter(
    (item) =>
      (!favorites || item.favorite) &&
      [item.name, item.organization, item.address, item.type, item.details]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <div className="button-row">
        <input
          aria-label="Поиск записей"
          placeholder="Поиск по справочнику"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button className={favorites ? 'chip selected' : 'chip'} onClick={() => setFavorites(!favorites)}>
          Избранное
        </button>
        <button className="primary" onClick={() => setEdit(emptyContact())}>
          <Plus size={18} /> Новая запись
        </button>
      </div>
      {edit && (
        <form
          className="panel tool-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (edit.name.trim())
              report(
                db.contacts
                  .put(edit)
                  .then(reload)
                  .then(() => setEdit(null)),
                notice,
              )
          }}
        >
          <label className="field">
            <span>Тип записи</span>
            <select value={edit.type} onChange={(event) => setEdit({ ...edit, type: event.target.value })}>
              {contactTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          {(
            [
              ['name', 'Имя или название'],
              ['organization', 'Организация'],
              ['address', 'Адрес'],
              ['details', 'Дополнительные сведения'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input
                required={key === 'name'}
                value={edit[key]}
                onChange={(event) => setEdit({ ...edit, [key]: event.target.value })}
              />
            </label>
          ))}
          <div className="button-row">
            <button className="primary">Сохранить запись</button>
            <button className="plain" type="button" onClick={() => setEdit(null)}>
              Отмена
            </button>
          </div>
        </form>
      )}
      <div className="document-list">
        {filtered.map((item) => (
          <div className="document-row" key={item.id}>
            <button className="document-name" onClick={() => setEdit(item)}>
              <strong>{item.name}</strong>
              <span>
                {item.type} · {item.organization || item.address}
              </span>
            </button>
            <button
              className="icon-button"
              aria-label="Переключить избранное"
              onClick={() =>
                report(db.contacts.put({ ...item, favorite: !item.favorite }).then(reload), notice)
              }
            >
              <Star size={18} fill={item.favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              className="icon-button danger"
              aria-label="Удалить запись"
              onClick={() => {
                if (confirm('Удалить запись?')) report(db.contacts.delete(item.id).then(reload), notice)
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
      </div>
      {!filtered.length && <p className="muted">Записей нет.</p>}
    </>
  )
}
export function Calendar({ items, open }: { items: DocumentRecord[]; open: (id: string) => void }) {
  const [view, setView] = useState(() => new Date())
  const [selected, setSelected] = useState('')
  const y = view.getFullYear(),
    m = view.getMonth()
  const start = (new Date(y, m, 1).getDay() + 6) % 7
  const count = new Date(y, m + 1, 0).getDate()
  const dates = items
    .flatMap((item) =>
      Object.entries(item.deadlines || {})
        .filter(([key, value]) => key !== 'sent' && key !== 'received' && value)
        .map(([key, value]) => ({ key, value, item })),
    )
    .sort((a, b) => a.value.localeCompare(b.value))
  const overdue = dates.filter(
    ({ key, value, item }) =>
      ['due', 'reply', 'check'].includes(key) &&
      value < today() &&
      !['Исполнен', 'Архивный'].includes(item.status),
  )
  const month = `${y}-${String(m + 1).padStart(2, '0')}`
  const rows = (data: typeof dates) =>
    data.length ? (
      <div className="document-list">
        {data.map(({ key, value, item }) => (
          <div className="document-row" key={item.id + key}>
            <button className="document-name" onClick={() => open(item.id)}>
              <strong>{item.title}</strong>
              <span>
                {deadlines[key as keyof typeof deadlines]} · {value.split('-').reverse().join('.')}
              </span>
            </button>
          </div>
        ))}
      </div>
    ) : (
      <p className="muted">Сроков нет.</p>
    )
  return (
    <>
      <div className="button-row">
        <button className="secondary" disabled={!dates.length} onClick={() => exportCalendar(items)}>
          <Download size={18} /> Скачать ICS
        </button>
      </div>
      <div className="panel calendar">
        <div className="section-heading">
          <button
            className="icon-button"
            aria-label="Предыдущий месяц"
            onClick={() => {
              setSelected('')
              setView(new Date(y, m - 1, 1))
            }}
          >
            <ChevronLeft size={20} />
          </button>
          <h2>{new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' }).format(view)}</h2>
          <button
            className="icon-button"
            aria-label="Следующий месяц"
            onClick={() => {
              setSelected('')
              setView(new Date(y, m + 1, 1))
            }}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="calendar-grid">
          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((day) => (
            <span key={day}>{day}</span>
          ))}
          {Array.from({ length: start }, (_, index) => (
            <span key={`blank-${index}`} />
          ))}
          {Array.from({ length: count }, (_, index) => {
            const day = `${month}-${String(index + 1).padStart(2, '0')}`
            return (
              <button
                key={day}
                className={selected === day ? 'selected' : ''}
                aria-label={day}
                onClick={() => setSelected(selected === day ? '' : day)}
              >
                {index + 1}
                {dates.some((date) => date.value === day) && <i />}
              </button>
            )
          })}
        </div>
      </div>
      <div className="profile-section">
        <h2>{selected ? selected.split('-').reverse().join('.') : 'Сроки в этом месяце'}</h2>
        {rows(dates.filter((date) => (selected ? date.value === selected : date.value.startsWith(month))))}
      </div>
      <div className="profile-section">
        <h2>Просроченные</h2>
        {rows(overdue)}
      </div>
    </>
  )
}
const emptyLaw = (): Law => ({
  id: crypto.randomUUID(),
  title: '',
  category: lawTypes[0],
  text: '',
  source: '',
  checked: '',
  note: '',
})
export function Legislation({ notice }: { notice: Notice }) {
  const [items, setItems] = useState<Law[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [favorite, setFavorite] = useState(false)
  const [edit, setEdit] = useState<Law | null>(null)
  const reload = () => db.laws.toArray().then(setItems)
  useEffect(() => {
    report(reload(), notice)
  }, [])
  const filtered = items.filter(
    (item) =>
      (!category || item.category === category) &&
      (!favorite || item.favorite) &&
      [item.title, item.text, item.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <p className="tool-hint">
        Сверяйте редакцию нормы на{' '}
        <a href="https://pravo.gov.ru/" target="_blank" rel="noreferrer">
          Официальном интернет-портале правовой информации
        </a>
        .
      </p>
      <div className="button-row">
        <input
          aria-label="Поиск норм"
          placeholder="Поиск по нормам и заметкам"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="Категория нормативного акта"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">Все акты</option>
          {lawTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
        <button className={favorite ? 'chip selected' : 'chip'} onClick={() => setFavorite(!favorite)}>
          Избранное
        </button>
        <button className="primary" onClick={() => setEdit(emptyLaw())}>
          <Plus size={18} /> Сохранить норму
        </button>
      </div>
      {edit && (
        <form
          className="panel tool-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (edit.title.trim() && edit.text.trim())
              report(
                db.laws
                  .put(edit)
                  .then(reload)
                  .then(() => setEdit(null)),
                notice,
              )
          }}
        >
          <label className="field">
            <span>Нормативный акт</span>
            <select
              value={edit.category}
              onChange={(event) => setEdit({ ...edit, category: event.target.value })}
            >
              {lawTypes.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          {(
            [
              ['title', 'Статья или название', 'text'],
              ['text', 'Текст нормы', 'long'],
              ['source', 'Ссылка на источник', 'url'],
              ['checked', 'Дата проверки', 'date'],
              ['note', 'Заметка', 'long'],
            ] as const
          ).map(([key, label, type]) => (
            <label key={key} className="field">
              <span>{label}</span>
              {type === 'long' ? (
                <textarea
                  required={key === 'text'}
                  value={edit[key]}
                  onChange={(event) => setEdit({ ...edit, [key]: event.target.value })}
                />
              ) : (
                <input
                  type={type}
                  required={key === 'title'}
                  value={edit[key]}
                  onChange={(event) => setEdit({ ...edit, [key]: event.target.value })}
                />
              )}
            </label>
          ))}
          <div className="button-row">
            <button className="primary">Сохранить норму</button>
            <button className="plain" type="button" onClick={() => setEdit(null)}>
              Отмена
            </button>
          </div>
        </form>
      )}
      <div className="document-list">
        {filtered.map((item) => (
          <div className="document-row" key={item.id}>
            <button className="document-name" onClick={() => setEdit(item)}>
              <strong>{item.title}</strong>
              <span>
                {item.category} ·{' '}
                {item.checked && item.source ? `Проверено пользователем ${item.checked}` : 'Не проверено'}
              </span>
            </button>
            <button
              className="icon-button"
              aria-label="Переключить избранное"
              onClick={() =>
                report(db.laws.put({ ...item, favorite: !item.favorite }).then(reload), notice)
              }
            >
              <Star size={18} fill={item.favorite ? 'currentColor' : 'none'} />
            </button>
            <button
              className="icon-button danger"
              aria-label="Удалить норму"
              onClick={() => {
                if (confirm('Удалить норму?')) report(db.laws.delete(item.id).then(reload), notice)
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
      </div>
      {!filtered.length && <p className="muted">Сохранённых норм нет.</p>}
    </>
  )
}
