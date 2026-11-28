import { useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { flushDocumentWrites } from './draft-writes'
import { appVersion, applyUpdate, checkForUpdate, useUpdateState } from './pwa'

export function UpdateSettings() {
  const state = useUpdateState()
  const messages = {
    idle: '',
    checking: 'Проверяем обновления…',
    current: 'Новых версий нет.',
    available: 'Доступна новая версия.',
    applying: 'Сохраняем черновики и применяем обновление…',
    offline: 'Подключитесь к интернету для проверки.',
    error: 'Не удалось проверить обновления. Повторите попытку.',
    unsupported: 'Обновления доступны в опубликованной версии приложения.',
  }
  return (
    <div className="update-settings">
      <p>
        Версия приложения <strong>{appVersion}</strong>
      </p>
      <button
        disabled={['checking', 'applying', 'unsupported'].includes(state)}
        onClick={() => void checkForUpdate(true)}
      >
        <RefreshCw size={18} /> Проверить обновления
      </button>
      <p className="muted" role="status">
        {messages[state]}
      </p>
    </div>
  )
}

export function UpdateNotice({ children }: { children: React.ReactNode }) {
  const state = useUpdateState()
  const [error, setError] = useState('')
  const applying = state === 'applying'
  return (
    <>
      <div inert={applying}>{children}</div>
      {(state === 'available' || applying) && (
        <section className="update-notice" aria-label="Обновление приложения">
          <div aria-live="polite">
            <strong>
              {applying ? 'Сохраняем черновики и обновляем приложение…' : 'Доступна новая версия'}
            </strong>
            {error && !applying && <p role="alert">{error}</p>}
          </div>
          <button
            className="primary"
            disabled={applying}
            onClick={() => {
              setError('')
              void applyUpdate(flushDocumentWrites).catch((error: Error) => setError(error.message))
            }}
          >
            <Download size={17} /> Обновить сейчас
          </button>
        </section>
      )}
    </>
  )
}
