import { useState } from 'react'
import { tasks } from './ai-tasks'

import { assistantEnabled, requestAssistant } from './assistant-client'
export { assistantEnabled } from './assistant-client'

type Task = keyof typeof tasks

function redact(text: string) {
  return text
    .replace(/\b[\w.%+-]+@[\w.-]+\.[a-z]{2,}\b/gi, '[электронная почта]')
    .replace(/(?<!\d)(?:\+7|8)[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g, '[телефон]')
    .replace(/(?<!\d)\d{4}\s+\d{6}(?!\d)/g, '[номер документа]')
    .replace(/(?<!\d)(?:\d[ -]?){10,20}(?!\d)/g, '[идентификатор]')
}

export function Assistant({ body = '', insert }: { body?: string; insert?: (value: string) => void }) {
  const [text, setText] = useState('')
  const [task, setTask] = useState<Task>('formal')
  const [token, setToken] = useState('')
  const [consent, setConsent] = useState(false)
  const [result, setResult] = useState('')
  const [failure, setFailure] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    if (!assistantEnabled || !consent || !text.trim() || !token) return
    setLoading(true)
    setResult('')
    setFailure('')
    setConsent(false)
    try {
      const data = await requestAssistant(task, text, token)
      if (typeof data.text !== 'string' || !data.text.trim()) throw new Error('Сервер не вернул текст')
      setResult(data.text)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Ошибка обращения к помощнику')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="panel tool-form">
      <label className="field">
        <span>Задача</span>
        <select
          value={task}
          onChange={(event) => {
            setTask(event.target.value as Task)
            setConsent(false)
          }}
        >
          {Object.entries(tasks).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Код доступа к серверу</span>
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      {body && (
        <button
          className="secondary"
          onClick={() => {
            setText(redact(body).slice(0, 12000))
            setConsent(false)
          }}
        >
          Загрузить текст и скрыть номера, телефон и почту
        </button>
      )}
      <label className="field">
        <span>Текст для отправки</span>
        <textarea
          rows={7}
          maxLength={12000}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setConsent(false)
          }}
        />
      </label>
      <p className="tool-hint">
        Проверьте текст перед отправкой и удалите имена, адреса и остальные конфиденциальные сведения.
        Правовые выводы помощника требуют проверки по официальному источнику.
      </p>
      <label className="check-row">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />{' '}
        Разрешаю отправить показанный текст внешнему ИИ-сервису
      </label>
      <div className="button-row">
        <button
          className="primary"
          disabled={loading || !consent || !token || !text.trim()}
          onClick={() => void submit()}
        >
          {loading ? 'Обработка…' : 'Отправить помощнику'}
        </button>
      </div>
      {failure && (
        <p role="alert" className="danger">
          {failure}
        </p>
      )}
      {result && (
        <>
          <label className="field">
            <span>Ответ помощника</span>
            <textarea rows={10} value={result} onChange={(event) => setResult(event.target.value)} />
          </label>
          {insert && (
            <button className="secondary" onClick={() => insert(result)}>
              Добавить в документ
            </button>
          )}
        </>
      )}
    </div>
  )
}
