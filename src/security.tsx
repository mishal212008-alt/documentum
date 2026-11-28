import { useEffect, useState, type ReactNode } from 'react'
import { LockKeyhole, ShieldCheck } from 'lucide-react'
import { db, protectedTables } from './store'
import { configureVault, lock, removeVault, unlock, type VaultConfig } from './vault'

type SecurityState = { config?: VaultConfig; update: (next?: VaultConfig) => void; lockApp: () => void }
export function SecurityGate({ children }: { children: (state: SecurityState) => ReactNode }) {
  const [config, setConfig] = useState<VaultConfig>()
  const [ready, setReady] = useState(false)
  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [channel] = useState(() =>
    typeof BroadcastChannel === 'function' ? new BroadcastChannel('documentum-vault-config') : undefined,
  )
  const lockApp = () => {
    lock()
    setLocked(true)
    setPassword('')
    setError('')
  }
  useEffect(() => {
    const read = () =>
      db.vault
        .get('key')
        .then((value) => {
          lock()
          setConfig(value)
          setLocked(!!value)
          setReady(true)
        })
        .catch(() => setError('Не удалось открыть хранилище'))
    void read()
    if (channel) channel.onmessage = () => void read()
    return () => channel?.close()
  }, [channel])
  useEffect(() => {
    if (!config || locked) return
    const period = config.timeout * 60_000
    let timer: ReturnType<typeof setTimeout>
    let last = Date.now()
    const reset = () => {
      last = Date.now()
      clearTimeout(timer)
      timer = setTimeout(lockApp, period)
    }
    const visibility = () => {
      if (!document.hidden && Date.now() - last >= period) lockApp()
    }
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel']
    reset()
    events.forEach((event) => window.addEventListener(event, reset, { passive: true }))
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearTimeout(timer)
      events.forEach((event) => window.removeEventListener(event, reset))
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [config, locked])
  if (!ready)
    return (
      <div className="security-gate" role="status">
        {error || 'Открываем рабочее пространство…'}
      </div>
    )
  if (!locked || !config)
    return children({
      config,
      lockApp,
      update: (next) => {
        setConfig(next)
        channel?.postMessage('updated')
      },
    })
  return (
    <main className="security-gate">
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault()
          setBusy(true)
          setError('')
          void unlock(password, config)
            .then(() => {
              setPassword('')
              setLocked(false)
            })
            .catch((error) => setError(error.message))
            .finally(() => setBusy(false))
        }}
      >
        <div className="category-icon">
          <LockKeyhole size={21} />
        </div>
        <h1>Документум заблокирован</h1>
        <label className="field">
          <span>Пароль хранилища</span>
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy || !password}>
          Открыть хранилище
        </button>
      </form>
    </main>
  )
}
export function VaultSettings({
  security,
  notice,
}: {
  security: SecurityState
  notice: (value: string) => void
}) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [timeout, setTimeout] = useState(5)
  const [busy, setBusy] = useState(false)
  const update = (action: Promise<VaultConfig | void>) => {
    setBusy(true)
    void action
      .then((value) => {
        security.update(value || undefined)
        setPassword('')
        setAgain('')
        notice(value ? 'Шифрование включено' : 'Шифрование отключено')
      })
      .catch((error) => notice(error.message))
      .finally(() => setBusy(false))
  }
  return (
    <div className="panel tool-form">
      {security.config ? (
        <>
          <p className="tool-hint">
            <ShieldCheck size={17} /> Данные в IndexedDB зашифрованы. Автоблокировка через{' '}
            {security.config.timeout} мин. бездействия.
          </p>
          <div className="button-row">
            <button className="primary" disabled={busy} onClick={security.lockApp}>
              <LockKeyhole size={17} /> Заблокировать
            </button>
            <button
              className="secondary danger"
              disabled={busy}
              onClick={() => {
                if (confirm('Отключить шифрование локальных данных?'))
                  update(removeVault(db, protectedTables))
              }}
            >
              Отключить шифрование
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (password !== again) {
              notice('Пароли различаются')
              return
            }
            update(configureVault(db, protectedTables, password, timeout))
          }}
        >
          <p className="tool-hint">
            Шифрование документов, профилей и справочников. Пароль нельзя восстановить.
          </p>
          <label className="field">
            <span>Пароль хранилища</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Повторите пароль</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              value={again}
              onChange={(event) => setAgain(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Автоблокировка, мин.</span>
            <select value={timeout} onChange={(event) => setTimeout(+event.target.value)}>
              {[1, 5, 10, 30].map((value) => (
                <option value={value} key={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={busy}>
            <ShieldCheck size={17} /> Включить шифрование
          </button>
        </form>
      )}
    </div>
  )
}
