import type { Template } from './catalog'
import { useMemo, useState } from 'react'
import { ArrowLeft, Download, Eye, Plus } from 'lucide-react'
import {
  automaticKinds,
  blankEvent,
  buildAutomatic,
  componentLabels,
  eventLines,
  formatComponent,
  parseRows,
  type AutoInput,
  type AutomaticKind,
  type Component,
  type EventCard,
} from './automation'
import { documentContent } from './document-content'
import { reviewDocument } from './document-review'
import { download, exportBlob, filename } from './export'
import { Paper } from './paper'
import { downloadBundle } from './workflow'
import type { Contact, DocumentRecord, Profile, Layout } from './store'

const eventLabels: Record<keyof EventCard, string> = {
  name: 'Название мероприятия',
  date: 'Дата мероприятия',
  time: 'Время',
  place: 'Место проведения',
  organizers: 'Ответственные лица',
  attendees: 'Участники',
  goal: 'Цель мероприятия',
  resources: 'Необходимые ресурсы',
}
const longEvent = new Set(['organizers', 'attendees', 'goal', 'resources'])
type Defaults = { recipient?: string; organization?: string; layout?: Layout }
export const blankAutomatic: AutoInput = {
  kind: 'memo',
  title: '',
  recipient: '',
  position: '',
  person: '',
  features: {},
  variants: {},
  event: blankEvent,
}

export function AutomaticComposer({
  profile,
  contacts,
  savedEvent,
  defaults,
  saveEvent,
  remember,
  save,
  notice,
}: {
  profile?: Profile
  contacts: Contact[]
  savedEvent?: EventCard
  defaults?: Defaults
  saveEvent: (value: EventCard) => void
  remember: (value: Defaults) => void
  save: (records: DocumentRecord[]) => Promise<void>
  notice: (message: string) => void
}) {
  const [input, setInput] = useState<AutoInput>({ ...blankAutomatic, recipient: defaults?.recipient ?? '' })
  const [showEvent, setShowEvent] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [batch, setBatch] = useState(false)
  const [rows, setRows] = useState('')
  const [preview, setPreview] = useState<{ record: DocumentRecord; template: Template }[]>()
  const [selected, select] = useState(0)
  const [pageWarnings, setPageWarnings] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [eventSaved, setEventSaved] = useState(false)
  const [nameError, setNameError] = useState('')
  const [declining, setDeclining] = useState(false)
  const update = (patch: Partial<AutoInput>) => setInput((current) => ({ ...current, ...patch }))
  const updateEvent = (patch: Partial<EventCard>) => {
    setEventSaved(false)
    setInput((current) => ({ ...current, event: { ...current.event, ...patch } }))
  }
  const component = (id: Component, label: string = componentLabels[id]) => {
    const text = input.features[id] ?? ''
    return (
      <div key={id}>
        <label className="field">
          <span>{label}</span>
          <textarea
            rows={id === 'task' ? 3 : 2}
            value={text}
            onChange={(event) =>
              setInput((current) => ({
                ...current,
                features: { ...current.features, [id]: event.target.value },
              }))
            }
          />
        </label>
        {!!text.trim() && (
          <div className="button-row">
            <button
              type="button"
              className="plain small"
              onClick={() =>
                setInput((current) => ({
                  ...current,
                  variants: { ...current.variants, [id]: (current.variants[id] ?? 0) ^ 1 },
                }))
              }
            >
              Вариант формулировки: {(input.variants[id] ?? 0) + 1} из 2
            </button>
            <small className="muted">{formatComponent(id, text, input.variants[id])}</small>
          </div>
        )}
      </div>
    )
  }
  const record = preview?.[selected]
  const rendered = useMemo(
    () => (record ? documentContent(record.record, record.template) : null),
    [record],
  )
  const reviews = useMemo(
    () =>
      preview?.map((item) => {
        const { body } = documentContent(item.record, item.template)
        return reviewDocument(item.record, item.template, body)
      }) ?? [],
    [preview],
  )
  const issues = [...(reviews[selected] ?? []), ...pageWarnings]
  const hasBatchIssues = reviews.some((issues) => issues.length > 0)
  const exportBatch = async (format: 'docx' | 'pdf') => {
    if (!preview?.length) return
    setBusy(true)
    try {
      await downloadBundle(
        preview.map((item) => item.record),
        (id) => preview.find((item) => item.template.id === id)!.template,
        format,
      )
    } catch {
      notice('Не удалось подготовить комплект')
    } finally {
      setBusy(false)
    }
  }
  const exportOne = async (format: 'docx' | 'pdf') => {
    if (!record || !rendered) return
    if (issues.length && !confirm(`Проверьте документ перед экспортом:\n${issues.join('\n')}\nПродолжить?`))
      return
    setBusy(true)
    try {
      download(
        await exportBlob({ ...record.record, rich: rendered.rich }, rendered.body, format),
        `${filename(record.record.title)}.${format}`,
      )
    } catch {
      notice('Не удалось подготовить файл')
    } finally {
      setBusy(false)
    }
  }
  if (record && rendered)
    return (
      <>
        <button className="plain back" onClick={() => setPreview(undefined)}>
          <ArrowLeft size={17} /> Изменить исходные данные
        </button>
        {preview!.length > 1 && (
          <label className="field">
            <span>Документ в комплекте</span>
            <select
              aria-label="Документ в комплекте"
              value={selected}
              onChange={(event) => select(+event.target.value)}
            >
              {preview!.map((item, index) => (
                <option key={item.record.id} value={index}>
                  {index + 1}. {item.record.values.to || item.record.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {hasBatchIssues && preview!.length > 1 && (
          <p className="inline-note">
            Проверьте замечания в документах комплекта. ZIP доступен после исправления исходных данных.
          </p>
        )}
        {issues.length > 0 && (
          <ul className="inline-note">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        )}
        <div className="button-row">
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              const problems = reviews.filter((issues) => issues.length)
              if (
                (problems.length || pageWarnings.length) &&
                !confirm(`В комплекте или предпросмотре есть замечания. Сохранить черновики для проверки?`)
              )
                return
              setBusy(true)
              try {
                remember({ recipient: input.recipient.trim(), organization: profile?.organization })
                await save(preview!.map((item) => item.record))
              } catch {
                notice('Не удалось сохранить черновики')
              } finally {
                setBusy(false)
              }
            }}
          >
            <Plus size={17} />
            {preview!.length === 1 ? 'Создать документ' : 'Сохранить все черновики'}
          </button>
          {preview!.length === 1 && (
            <>
              <button className="secondary" disabled={busy} onClick={() => void exportOne('docx')}>
                <Download size={17} /> Word
              </button>
              <button className="secondary" disabled={busy} onClick={() => void exportOne('pdf')}>
                <Download size={17} /> PDF
              </button>
            </>
          )}
          {preview!.length > 1 && (
            <>
              <button
                className="secondary"
                disabled={busy || hasBatchIssues || pageWarnings.length > 0}
                onClick={() => void exportBatch('docx')}
              >
                <Download size={17} /> Word ZIP
              </button>
              <button
                className="secondary"
                disabled={busy || hasBatchIssues || pageWarnings.length > 0}
                onClick={() => void exportBatch('pdf')}
              >
                <Download size={17} /> PDF ZIP
              </button>
            </>
          )}
        </div>
        <Paper
          record={{ ...record.record, rich: rendered.rich }}
          body={rendered.body}
          report={setPageWarnings}
        />
      </>
    )
  const validBatch =
    !batch ||
    (eventLines(rows).length > 0 &&
      eventLines(rows).length <= 40 &&
      eventLines(rows).every((line) => line.split(';').length <= 4 && line.split(';')[0].trim()))
  const contentReady =
    input.kind === 'participants'
      ? !!input.event.attendees.trim()
      : input.kind === 'order'
        ? !!(input.features.task?.trim() || input.features.request?.trim())
        : !!(
            input.event.name.trim() ||
            input.event.goal.trim() ||
            Object.values(input.features).some((value) => value?.trim())
          )
  return (
    <>
      <label className="field">
        <span>Вид документа</span>
        <select
          aria-label="Вид документа"
          value={input.kind}
          onChange={(event) => update({ kind: event.target.value as AutomaticKind, title: '' })}
        >
          {Object.entries(automaticKinds).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {profile && (
        <p className="muted tool-hint">Отправитель и подпись подставляются из профиля «{profile.name}».</p>
      )}
      {contacts.length > 0 && (
        <label className="field">
          <span>Адресат из справочника</span>
          <select
            aria-label="Адресат из справочника"
            value=""
            onChange={(event) => {
              const contact = contacts.find((item) => item.id === event.target.value)
              if (contact)
                update({
                  recipient: [contact.name, contact.organization, contact.address]
                    .filter(Boolean)
                    .join('\n'),
                })
            }}
          >
            <option value="">Выбрать сохранённого адресата</option>
            {contacts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Адресат</span>
        <textarea
          rows={2}
          value={input.recipient}
          onChange={(event) => update({ recipient: event.target.value })}
        />
      </label>
      <label className="field">
        <span>Название мероприятия</span>
        <input value={input.event.name} onChange={(event) => updateEvent({ name: event.target.value })} />
      </label>
      <label className="field">
        <span>Дата мероприятия</span>
        <input
          type="date"
          value={input.event.date}
          onChange={(event) => updateEvent({ date: event.target.value })}
        />
      </label>
      {component('goal')}
      {input.kind === 'order'
        ? component('task', 'Поручение (каждый пункт с новой строки)')
        : component('request', 'Необходимые действия')}
      <div className="button-row">
        <button
          className="secondary small"
          aria-expanded={showEvent}
          onClick={() => setShowEvent(!showEvent)}
        >
          Карточка мероприятия
        </button>
        <button className="secondary small" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          Дополнительные сведения
        </button>
      </div>
      {(showEvent || input.kind === 'participants') && (
        <>
          {savedEvent && (
            <button className="plain small" onClick={() => updateEvent(savedEvent)}>
              Подставить сохранённую карточку
            </button>
          )}
          {(Object.keys(eventLabels) as (keyof EventCard)[])
            .filter((key) => !['name', 'date'].includes(key))
            .map((key) => (
              <label className="field" key={key}>
                <span>{eventLabels[key]}</span>
                {longEvent.has(key) ? (
                  <textarea
                    rows={3}
                    value={input.event[key]}
                    onChange={(event) => updateEvent({ [key]: event.target.value })}
                  />
                ) : (
                  <input
                    type={key === 'time' ? 'time' : 'text'}
                    value={input.event[key]}
                    onChange={(event) => updateEvent({ [key]: event.target.value })}
                  />
                )}
              </label>
            ))}
          <button
            className="secondary small"
            disabled={!input.event.name.trim()}
            onClick={() => {
              saveEvent(input.event)
              setEventSaved(true)
            }}
          >
            Сохранить карточку мероприятия
          </button>
          {eventSaved && (
            <p role="status" className="muted">
              Карточка сохранена на устройстве.
            </p>
          )}
        </>
      )}
      {input.kind === 'letter' && (
        <label className="field">
          <span>Тема письма</span>
          <input value={input.topic ?? ''} onChange={(event) => update({ topic: event.target.value })} />
        </label>
      )}
      {advanced && (
        <>
          <label className="field">
            <span>Своё название документа</span>
            <input value={input.title} onChange={(event) => update({ title: event.target.value })} />
          </label>
          <label className="field">
            <span>Дата документа</span>
            <input
              type="date"
              value={input.documentDate ?? ''}
              onChange={(event) => update({ documentDate: event.target.value })}
            />
            <small>Пустое поле означает текущую дату.</small>
          </label>
          <label className="field">
            <span>Номер документа</span>
            <input
              value={input.documentNumber ?? ''}
              onChange={(event) => update({ documentNumber: event.target.value })}
            />
          </label>
          <details>
            <summary>ФИО и должность в дательном падеже</summary>
            <label className="field">
              <span>Должность адресата</span>
              <input
                value={input.position}
                onChange={(event) => update({ position: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Фамилия, имя, отчество адресата</span>
              <input value={input.person} onChange={(event) => update({ person: event.target.value })} />
            </label>
            <p className="tool-hint muted">Склонённый вариант можно исправить в поле «Адресат».</p>
            <button
              className="secondary small"
              disabled={declining || (!input.person.trim() && !input.position.trim())}
              onClick={async () => {
                setDeclining(true)
                setNameError('')
                try {
                  const { declineRecipient } = await import('./local-language')
                  const value = await declineRecipient(input.person, input.position)
                  update({ recipient: value, person: '', position: '' })
                } catch {
                  setNameError('Не удалось определить падеж. Укажите нужную форму в поле «Адресат».')
                } finally {
                  setDeclining(false)
                }
              }}
            >
              Подставить в поле «Адресат»
            </button>
            {nameError && <p role="alert">{nameError}</p>}
          </details>
          {(Object.keys(componentLabels) as Component[])
            .filter((id) => id !== 'goal' && id !== (input.kind === 'order' ? 'task' : 'request'))
            .map((id) => component(id))}
        </>
      )}
      <label className="check-row">
        <input type="checkbox" checked={batch} onChange={(event) => setBatch(event.target.checked)} />{' '}
        Создать несколько однотипных документов
      </label>
      {batch && (
        <label className="field">
          <span>Список получателей</span>
          <textarea
            rows={5}
            value={rows}
            onChange={(event) => setRows(event.target.value)}
            placeholder="ФИО; должность; организация; адресат"
          />
          <small>
            До 40 строк. В тексте можно использовать{' '}
            {'{{ФИО}}, {{Должность}}, {{Организация}}, {{Адресат}}'}.
          </small>
        </label>
      )}
      <button
        className="primary"
        disabled={!validBatch || !contentReady}
        onClick={() => {
          select(0)
          setPageWarnings([])
          setPreview(
            (batch ? parseRows(rows) : [undefined]).map((row) =>
              buildAutomatic(input, profile, row, defaults),
            ),
          )
        }}
      >
        <Eye size={17} /> Сформировать и посмотреть
      </button>
    </>
  )
}
