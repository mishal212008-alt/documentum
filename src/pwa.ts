import { useSyncExternalStore } from 'react'

export const appVersion = __APP_VERSION__
type UpdateState =
  | 'idle'
  | 'checking'
  | 'current'
  | 'available'
  | 'applying'
  | 'offline'
  | 'error'
  | 'unsupported'
const supported = import.meta.env.PROD && 'serviceWorker' in navigator
let state: UpdateState = supported ? 'idle' : 'unsupported'
let reloadOnActivation = false
let activationTimeout: ReturnType<typeof setTimeout> | undefined
let checking: Promise<void> | undefined
const subscribers = new Set<() => void>()

function publish(next: UpdateState) {
  if (next === state) return
  state = next
  subscribers.forEach((subscriber) => subscriber())
}
function subscribe(subscriber: () => void) {
  subscribers.add(subscriber)
  return () => subscribers.delete(subscriber)
}
export const useUpdateState = () => useSyncExternalStore(subscribe, () => state)

const base = new URL(import.meta.env.BASE_URL, location.href)
const registration = supported
  ? navigator.serviceWorker
      .register(new URL('sw.js', base), {
        scope: base.pathname,
        updateViaCache: 'none',
      })
      .catch(() => {
        publish('error')
        return undefined
      })
  : Promise.resolve(undefined)

export async function checkForUpdate(manual = false) {
  if (!supported || state === 'applying' || state === 'available') return
  if (!navigator.onLine) {
    if (manual) publish('offline')
    return
  }
  if (manual) publish('checking')
  if (checking) return checking
  checking = (async () => {
    try {
      const workerRegistration = await registration
      if (!workerRegistration) throw new Error('Service worker unavailable')
      await workerRegistration.update()
      if (workerRegistration.waiting && navigator.serviceWorker.controller) publish('available')
      else if (state === 'checking' && !workerRegistration.installing) publish('current')
    } catch {
      if (state === 'checking') publish(navigator.onLine ? 'error' : 'offline')
    }
  })().finally(() => {
    checking = undefined
  })
  return checking
}

export async function applyUpdate(save: () => Promise<void>) {
  if (state !== 'available') return
  const workerRegistration = await registration
  const waiting = workerRegistration?.waiting
  if (!waiting) return
  publish('applying')
  try {
    await save()
  } catch {
    publish('available')
    throw new Error('Не удалось сохранить черновик. Обновление отложено.')
  }

  reloadOnActivation = true
  activationTimeout = setTimeout(() => {
    reloadOnActivation = false
    publish('available')
  }, 15_000)
  waiting.postMessage({ type: 'SKIP_WAITING' })
}

if (supported) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadOnActivation) {
      clearTimeout(activationTimeout)
      location.reload()
    } else if (state === 'available') publish('current')
  })
  void registration.then((workerRegistration) => {
    if (!workerRegistration) return
    const announce = () => {
      if (workerRegistration.waiting && navigator.serviceWorker.controller && state !== 'applying') {
        publish('available')
      }
    }
    const watchInstalling = () => {
      const worker = workerRegistration.installing
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') {
          announce()
          if (state === 'checking' && !navigator.serviceWorker.controller) publish('current')
        }
        if (worker.state === 'redundant' && state === 'checking') publish('error')
      })
    }
    workerRegistration.addEventListener('updatefound', watchInstalling)
    watchInstalling()
    announce()
    const checkVisible = () => {
      if (document.visibilityState === 'visible') void checkForUpdate()
    }
    document.addEventListener('visibilitychange', checkVisible)
    window.addEventListener('pageshow', checkVisible)
    window.addEventListener('online', checkVisible)
    checkVisible()
  })
}
