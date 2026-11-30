import { useEffect, useRef, useState } from 'react'
import { Bookmark, Mic, Plus, Trash2 } from 'lucide-react'
import { editingTasks } from './ai-tasks'
import { assistantEnabled, requestAssistant, variantLabels } from './assistant-client'
import { phraseCategories, standardPhrases, type PhraseCategory, type PhraseLibrary } from './text-tools'
import { RecognitionService, type Recognition } from './voice'

export function Phrases({
  library,
  change,
  insert,
}: {
  library: PhraseLibrary
  change: (library: PhraseLibrary) => void
  insert: (text: string) => void
}) {
  const [query, search] = useState('')
  const [category, filter] = useState<PhraseCategory | ''>('')
  const [favorites, showFavorites] = useState(false)
  const [custom, editCustom] = useState(false)
  const [text, setText] = useState('')
  const [newCategory, setCategory] = useState<PhraseCategory>(phraseCategories[0])
  const list = [...library.custom, ...standardPhrases].filter(
    (item) =>
      (!category || category === item.category) &&
      (!favorites || library.favorites.includes(item.id)) &&
      item.text.toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU')),
  )
  return (
    <>
      <label className="field">
        <span>Поиск формулировок</span>
        <input value={query} onChange={(event) => search(event.target.value)} />
      </label>
      <label className="field">
        <span>Назначение</span>
        <select
          aria-label="Назначение формулировки"
          value={category}
          onChange={(event) => filter(event.target.value as PhraseCategory | '')}
        >
          <option value="">Все назначения</option>
          {phraseCategories.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button
          className="secondary small"
          aria-pressed={favorites}
          onClick={() => showFavorites(!favorites)}
        >
          Избранное
        </button>
        <button className="secondary small" aria-expanded={custom} onClick={() => editCustom(!custom)}>
          <Plus size={16} /> Своя формулировка
        </button>
      </div>
      {custom && (
        <form
          className="panel"
          onSubmit={(event) => {
            event.preventDefault()
            if (!text.trim()) return
            change({
              ...library,
              custom: [
                { id: crypto.randomUUID(), category: newCategory, text: text.trim() },
                ...library.custom,
              ],
            })
            setText('')
            editCustom(false)
            filter('')
            search('')
            showFavorites(false)
          }}
        >
          <label className="field">
            <span>Назначение новой формулировки</span>
            <select
              value={newCategory}
              onChange={(event) => setCategory(event.target.value as PhraseCategory)}
            >
              {phraseCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Новая формулировка</span>
            <textarea
              maxLength={1000}
              rows={3}
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
            />
          </label>
          <button className="primary small" type="submit">
            Сохранить формулировку
          </button>
        </form>
      )}
      <ul className="phrase-results">
        {list.map((item) => {
          const saved = library.favorites.includes(item.id)
          return (
            <li className="panel" key={item.id}>
              <small className="muted">{item.category}</small>
              <p>{item.text}</p>
              <div className="button-row">
                <button className="secondary small" onClick={() => insert(item.text)}>
                  Вставить
                </button>
                <button
                  className="icon-button"
                  aria-label={saved ? 'Убрать из избранного' : 'В избранное'}
                  aria-pressed={saved}
                  onClick={() =>
                    change({
                      ...library,
                      favorites: saved
                        ? library.favorites.filter((id) => id !== item.id)
                        : [...library.favorites, item.id],
                    })
                  }
                >
                  <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
                </button>
                {library.custom.some((custom) => custom.id === item.id) && (
                  <button
                    className="icon-button danger"
                    aria-label="Удалить свою формулировку"
                    onClick={() => {
                      if (confirm('Удалить собственную формулировку?'))
                        change({
                          custom: library.custom.filter((custom) => custom.id !== item.id),
                          favorites: library.favorites.filter((id) => id !== item.id),
                        })
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {!list.length && <p className="muted">Формулировки не найдены.</p>}
    </>
  )
}

export function Dictation({ insert }: { insert: (text: string) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [active, setActive] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  useEffect(
    () => () => {
      const engine = recognition.current
      if (engine) {
        engine.onend = engine.onresult = engine.onerror = null
        engine.abort()
      }
    },
    [],
  )
  const start = () => {
    if (!RecognitionService) return
    setError('')
    try {
      const engine = new RecognitionService()
      if (typeof engine.processLocally !== 'boolean') {
        setError('Устройство не поддерживает локальную диктовку. Введите текст вручную.')
        return
      }
      engine.processLocally = true
      engine.lang = 'ru-RU'
      engine.continuous = true
      engine.interimResults = false
      engine.onresult = (event) => {
        const parts = Array.from(event.results)
          .slice(event.resultIndex)
          .filter((result) => result.isFinal)
        const spoken = parts
          .map((result) => result[0].transcript.trim())
          .filter(Boolean)
          .join(' ')
        if (spoken) setText((previous) => [previous.trimEnd(), spoken].filter(Boolean).join(' '))
      }
      engine.onerror = (event) =>
        setError(
          event.error === 'not-allowed' || event.error === 'service-not-allowed'
            ? 'Нет доступа к микрофону. Проверьте разрешения браузера.'
            : event.error === 'audio-capture'
              ? 'Микрофон не найден.'
              : event.error === 'no-speech'
                ? 'Речь не распознана. Попробуйте ещё раз.'
                : 'Распознавание недоступно. Можно ввести текст вручную.',
        )
      engine.onend = () => setActive(false)
      recognition.current = engine
      engine.start()
      setActive(true)
    } catch {
      setError('Не удалось запустить распознавание. Введите текст вручную.')
    }
  }
  return (
    <>
      <p className="tool-hint">
        {RecognitionService
          ? 'Диктовка работает на устройстве при наличии локального языкового пакета. Микрофон включается после нажатия «Начать диктовку».'
          : 'Этот браузер не поддерживает распознавание речи. Введите текст вручную или используйте диктовку клавиатуры телефона.'}
      </p>
      {RecognitionService && (
        <button className="secondary" onClick={() => (active ? recognition.current?.stop() : start())}>
          <Mic size={17} /> {active ? 'Остановить диктовку' : 'Начать диктовку'}
        </button>
      )}
      {error && (
        <p className="danger" role="alert">
          {error}
        </p>
      )}
      <label className="field">
        <span>Текст для вставки</span>
        <textarea rows={6} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button className="primary" disabled={!text.trim() || active} onClick={() => insert(text)}>
        Вставить текст
      </button>
    </>
  )
}

const cases = {
  genitive: 'Родительный',
  dative: 'Дательный',
  accusative: 'Винительный',
  instrumental: 'Творительный',
  prepositional: 'Предложный',
}
export function Declension({ selected, insert }: { selected: string; insert: (text: string) => void }) {
  const namePattern = /^[А-ЯЁа-яё]+(?:-[А-ЯЁа-яё]+)*$/u
  const words = selected.trim().split(/\s+/)
  const valid = (words.length === 2 || words.length === 3) && words.every((word) => namePattern.test(word))
  const [last, setLast] = useState(valid ? words[0] : '')
  const [first, setFirst] = useState(valid ? words[1] : '')
  const [middle, setMiddle] = useState(valid ? (words[2] ?? '') : '')
  const [gender, setGender] = useState<'male' | 'female' | ''>('')
  const [decline, setDecline] = useState('dative')
  const [result, setResult] = useState('')
  const [failure, setFailure] = useState('')
  const invalidate = (fn: () => void) => {
    fn()
    setResult('')
  }
  return (
    <>
      <div className="layout-fields">
        <label className="field">
          <span>Фамилия</span>
          <input value={last} onChange={(event) => invalidate(() => setLast(event.target.value))} />
        </label>
        <label className="field">
          <span>Имя</span>
          <input value={first} onChange={(event) => invalidate(() => setFirst(event.target.value))} />
        </label>
        <label className="field">
          <span>Отчество</span>
          <input value={middle} onChange={(event) => invalidate(() => setMiddle(event.target.value))} />
        </label>
        <label className="field">
          <span>Падеж</span>
          <select value={decline} onChange={(event) => invalidate(() => setDecline(event.target.value))}>
            {Object.entries(cases).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Склонение по роду</span>
          <select
            value={gender}
            onChange={(event) => invalidate(() => setGender(event.target.value as typeof gender))}
          >
            <option value="">По отчеству</option>
            <option value="male">Мужское</option>
            <option value="female">Женское</option>
          </select>
        </label>
      </div>
      <button
        className="secondary"
        disabled={
          !namePattern.test(last.trim()) ||
          !namePattern.test(first.trim()) ||
          (middle.trim() !== '' && !namePattern.test(middle.trim())) ||
          (!gender && !middle.trim())
        }
        onClick={async () => {
          setFailure('')
          try {
            const { default: petrovich } = await import('petrovich')
            const person = petrovich(
              {
                last: last.trim(),
                first: first.trim(),
                ...(middle.trim() ? { middle: middle.trim() } : {}),
                ...(gender ? { gender } : {}),
              },
              decline,
            )
            setResult([person.last, person.first, person.middle].filter(Boolean).join(' '))
          } catch {
            setFailure('Не удалось просклонять ФИО. Укажите нужную форму вручную.')
          }
        }}
      >
        Просклонять
      </button>
      {failure && (
        <p className="danger" role="alert">
          {failure}
        </p>
      )}
      <label className="field">
        <span>Проверьте и поправьте результат</span>
        <input value={result} onChange={(event) => setResult(event.target.value)} />
      </label>
      <button className="primary" disabled={!result.trim()} onClick={() => insert(result.trim())}>
        Применить ФИО
      </button>
    </>
  )
}

export type Scope = 'selection' | 'document'
export type EditSnapshot = { original: string; html: string }
export function SmartText({
  initialScope,
  selected,
  whole,
  typography,
  replace,
}: {
  initialScope: Scope
  selected?: EditSnapshot
  whole: EditSnapshot
  typography: (scope: Scope, paragraphs: boolean, rewrite?: (text: string) => string) => EditSnapshot
  replace: (scope: Scope, value: string, rich: boolean) => void
}) {
  const [scope, selectScope] = useState(initialScope)
  const [action, selectAction] = useState('typography')
  const [token, setToken] = useState('')
  const [consent, setConsent] = useState(false)
  const [verified, setVerified] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [options, setOptions] = useState<{ label: string; value: string; html?: string }[]>([])
  const [chosen, choose] = useState(0)
  const current = (scope === 'selection' ? selected : whole) ?? whole
  const local = ['typography', 'paragraphs', 'formal-local', 'spelling'].includes(action)
  const proposal = options[chosen]
  const clear = () => {
    setOptions([])
    choose(0)
    setVerified(false)
    setConsent(false)
    setError('')
  }
  const analyze = async () => {
    clear()
    if (action === 'spelling') {
      setBusy(true)
      try {
        const { checkSpelling } = await import('./local-language')
        const unknown = await checkSpelling(current.original)
        setError(
          unknown.length
            ? unknown
                .map(
                  (item) =>
                    item.word + (item.suggestions.length ? ' → ' + item.suggestions.join(', ') : ''),
                )
                .join('; ')
            : 'Незнакомых слов в проверяемой части текста нет.',
        )
      } catch {
        setError('Не удалось запустить локальную проверку.')
      } finally {
        setBusy(false)
      }
      return
    }
    if (action === 'formal-local') {
      const { formalSuggestions } = await import('./local-language')
      const result = typography(scope, false, formalSuggestions)
      if (result.html === current.html) {
        setError('Известных разговорных оборотов и повторов не найдено.')
        return
      }
      setOptions([{ label: 'Предложение по правилам', value: result.original, html: result.html }])
      return
    }
    if (local) {
      const result = typography(scope, action === 'paragraphs')
      if (result.html === current.html) {
        setError('Исправления не требуются.')
        return
      }
      setOptions([{ label: 'Результат оформления', value: result.original, html: result.html }])
      return
    }
    setBusy(true)
    try {
      const result = await requestAssistant(action, current.original, token)
      const variants =
        action === 'variants'
          ? Object.entries(variantLabels).flatMap(([key, label]) => {
              const value = result.variants?.[key as keyof typeof variantLabels]
              return typeof value === 'string' && value.trim() ? [{ label, value }] : []
            })
          : typeof result.text === 'string' && result.text.trim()
            ? [{ label: 'Предложение ИИ', value: result.text }]
            : []
      if (!variants.length) throw new Error('Помощник не вернул результат.')
      setOptions(variants)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось обработать текст.')
    } finally {
      setBusy(false)
    }
  }
  const numbers = (text: string) => (text.match(/\d+(?:[.,:/-]\d+)*/g) ?? []).sort().join('|')
  return (
    <>
      <label className="field">
        <span>Фрагмент для обработки</span>
        <select
          aria-label="Фрагмент для обработки"
          value={scope}
          disabled={busy}
          onChange={(event) => {
            selectScope(event.target.value as Scope)
            clear()
          }}
        >
          {selected && <option value="selection">Выделенный текст</option>}
          <option value="document">Весь документ</option>
        </select>
      </label>
      <label className="field">
        <span>Действие</span>
        <select
          aria-label="Действие с текстом"
          value={action}
          disabled={busy}
          onChange={(event) => {
            selectAction(event.target.value)
            clear()
          }}
        >
          <option value="typography">Пробелы, кавычки, тире и даты · офлайн</option>
          <option value="paragraphs">Оформление и пустые абзацы · офлайн</option>
          <option value="formal-local">Разговорные обороты и повторы · офлайн</option>
          <option value="spelling">Словарная проверка орфографии · офлайн</option>
          {assistantEnabled && (
            <optgroup label="Обработка с ИИ">
              {Object.entries(editingTasks).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <label className="field">
        <span>Исходный текст</span>
        <textarea readOnly rows={5} value={current.original} />
      </label>
      {!local &&
        (assistantEnabled ? (
          <>
            <label className="field">
              <span>Код доступа к серверу ИИ</span>
              <input
                type="password"
                value={token}
                autoComplete="off"
                disabled={busy}
                onChange={(event) => setToken(event.target.value)}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(event) => setConsent(event.target.checked)}
              />
              Разрешаю отправить показанный текст серверу ИИ и поставщику модели
            </label>
            <p className="tool-hint">
              Для конфиденциальных документов выделите только фрагмент, который можно передать. При замене
              всего текста форматирование формируется заново из абзацев результата.
            </p>
          </>
        ) : (
          <p className="inline-note">
            Сервер ИИ не подключён. Локальное оформление, склонение ФИО и библиотека доступны офлайн.
          </p>
        ))}
      <button
        className="secondary"
        disabled={
          busy ||
          !current.original.trim() ||
          (!local && (!assistantEnabled || !consent || !token || current.original.length > 12000))
        }
        onClick={() => void analyze()}
      >
        {busy ? 'Обработка…' : 'Показать результат'}
      </button>
      {!local && current.original.length > 12000 && (
        <p className="tool-hint">Для ИИ выделите фрагмент до 12 000 символов.</p>
      )}
      {error && (
        <p className="muted" role="status">
          {error}
        </p>
      )}
      {proposal && (
        <>
          {options.length > 1 && (
            <label className="field">
              <span>Вариант формулировки</span>
              <select
                value={chosen}
                onChange={(event) => {
                  choose(+event.target.value)
                  setVerified(false)
                }}
              >
                {options.map((option, index) => (
                  <option key={option.label} value={index}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Обработанный вариант</span>
            <textarea readOnly rows={6} value={proposal.value} />
          </label>
          {!local && (
            <>
              {numbers(current.original) !== numbers(proposal.value) && (
                <p className="inline-note">
                  Варианты различаются числовыми данными. Проверьте даты, суммы и реквизиты.
                </p>
              )}
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(event) => setVerified(event.target.checked)}
                />
                Проверил факты, фамилии, даты, суммы и смысл. Подтверждаю замену.
              </label>
            </>
          )}
          <div className="button-row">
            <button
              className="primary"
              disabled={!local && !verified}
              onClick={() => replace(scope, proposal.html ?? proposal.value, proposal.html !== undefined)}
            >
              Применить изменения
            </button>
          </div>
        </>
      )}
    </>
  )
}
