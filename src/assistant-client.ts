const endpoint = import.meta.env.VITE_ASSISTANT_URL as string | undefined
export const assistantEnabled = Boolean(endpoint)
export const variantLabels = {
  formal: 'Стандартный официально-деловой',
  strict: 'Строгий официальный',
  brief: 'Краткий',
  detailed: 'Развёрнутый',
  polite: 'Вежливый',
} as const
export type Variant = keyof typeof variantLabels
export async function requestAssistant(task: string, text: string, token: string) {
  if (!endpoint) throw new Error('Сервер помощника не подключён')
  const target = new URL(endpoint, location.href)
  if (
    target.protocol !== 'https:' &&
    !(target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname))
  )
    throw new Error('Адрес сервера должен использовать HTTPS')
  const response = await fetch(target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ task, text }),
    signal: AbortSignal.timeout(60_000),
    redirect: 'error',
  })
  if (!response.ok)
    throw new Error(
      response.status === 401
        ? 'Код доступа отклонён сервером'
        : response.status === 429
          ? 'Слишком много запросов. Повторите позже.'
          : 'Сервер помощника не обработал запрос',
    )
  return (await response.json()) as { text?: string; variants?: Partial<Record<Variant, string>> }
}
