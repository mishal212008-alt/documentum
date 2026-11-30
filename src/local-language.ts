import { polishTypography } from './text-tools'

const dativePositions: [string, string][] = [
  ['заместитель директора', 'заместителю директора'],
  ['заместитель руководителя', 'заместителю руководителя'],
  ['генеральный директор', 'генеральному директору'],
  ['главный бухгалтер', 'главному бухгалтеру'],
  ['директор', 'директору'],
  ['руководитель', 'руководителю'],
  ['начальник', 'начальнику'],
  ['председатель', 'председателю'],
  ['ректор', 'ректору'],
  ['декан', 'декану'],
  ['заведующий', 'заведующему'],
  ['заведующая', 'заведующей'],
]
export async function declineRecipient(name: string, position: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const job = position.trim()
  const lower = job.toLocaleLowerCase('ru-RU')
  const known = dativePositions.find(([prefix]) => lower === prefix || lower.startsWith(prefix + ' '))
  if (job && !known) throw new Error('Unknown job title')
  if (
    words.length &&
    (words.length !== 3 ||
      !words.every((word) => /^[А-ЯЁа-яё]+(?:-[А-ЯЁа-яё]+)*$/u.test(word)) ||
      !/(?:ич|на)$/iu.test(words[2]))
  )
    throw new Error('Unknown name form')
  const lowered = known ? known[1] + job.slice(known[0].length) : ''
  const declinedJob =
    lowered && /^[А-ЯЁ]/u.test(job) ? lowered[0].toLocaleUpperCase('ru-RU') + lowered.slice(1) : lowered
  if (!words.length) return declinedJob
  const { default: petrovich } = await import('petrovich')
  const person = petrovich({ last: words[0], first: words[1], middle: words[2] }, 'dative')
  return [declinedJob, [person.last, person.first, person.middle].join(' ')].filter(Boolean).join('\n')
}

const officialPhrases: [RegExp, string][] = [
  [/(?<![А-ЯЁа-яё])хочу попросить(?![А-ЯЁа-яё])/giu, 'прошу'],
  [/(?<![А-ЯЁа-яё])хотим попросить(?![А-ЯЁа-яё])/giu, 'просим'],
  [/(?<![А-ЯЁа-яё])ставлю вас в известность(?![А-ЯЁа-яё])/giu, 'довожу до вашего сведения'],
  [/(?<![А-ЯЁа-яё])заранее спасибо(?![А-ЯЁа-яё])/giu, 'благодарю за содействие'],
  [/(?<![А-ЯЁа-яё])на всякий случай сообщаю(?![А-ЯЁа-яё])/giu, 'дополнительно сообщаю'],
]
export function formalSuggestions(text: string) {
  let next = polishTypography(text)
  for (const [pattern, replacement] of officialPhrases)
    next = next.replace(pattern, (match) =>
      /^[А-ЯЁ]/u.test(match)
        ? replacement[0].toLocaleUpperCase('ru-RU') + replacement.slice(1)
        : replacement,
    )
  return next.replace(/(?<![А-ЯЁа-яё])([А-ЯЁа-яё]{2,})[ \u00a0]+\1(?![А-ЯЁа-яё])/giu, '$1')
}

export async function checkSpelling(text: string): Promise<{ word: string; suggestions: string[] }[]> {
  const words = [...new Set(text.match(/(?<![\p{L}\d])[а-яё][а-яё-]{2,}(?![\p{L}\d])/gu) ?? [])].slice(
    0,
    800,
  )
  if (!words.length) return []
  const worker = new Worker(new URL('./spelling-worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise((resolve, reject) => {
      worker.onerror = () => reject(new Error('Не удалось открыть словарь'))
      worker.onmessage = (event) =>
        event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.words)
      worker.postMessage(words)
    })
  } finally {
    worker.terminate()
  }
}
