// Let Workbox activate new releases while the current editor stays open.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const base = new URL(import.meta.env.BASE_URL, location.href)
  void navigator.serviceWorker.register(new URL('sw.js', base), { scope: base.pathname }).then(
    (registration) => {
      const check = () => {
        if (navigator.onLine && document.visibilityState === 'visible') {
          void registration.update().catch(() => {
            // The cached release stays usable when the update server is unreachable.
          })
        }
      }
      window.addEventListener('online', check)
      document.addEventListener('visibilitychange', check)
    },
    (error) => console.warn('Не удалось зарегистрировать сервис-воркер', error),
  )
}
