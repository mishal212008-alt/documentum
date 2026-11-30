import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'

const {
  OPENAI_API_KEY,
  DOCUMENTUM_ASSISTANT_TOKEN,
  DOCUMENTUM_ASSISTANT_ORIGIN,
  DOCUMENTUM_ASSISTANT_MODEL,
  PORT = '8787',
} = process.env
if (
  !OPENAI_API_KEY ||
  !DOCUMENTUM_ASSISTANT_TOKEN ||
  DOCUMENTUM_ASSISTANT_TOKEN.length < 24 ||
  !DOCUMENTUM_ASSISTANT_ORIGIN ||
  !DOCUMENTUM_ASSISTANT_MODEL
) {
  throw new Error(
    'Задайте OPENAI_API_KEY, DOCUMENTUM_ASSISTANT_TOKEN (от 24 символов), DOCUMENTUM_ASSISTANT_ORIGIN и DOCUMENTUM_ASSISTANT_MODEL',
  )
}
const tasks = {
  rephrase: 'Переформулируй, сохраняя смысл.',
  clarity: 'Улучши грамматику и ясность формулировок.',
  deduplicate: 'Удали повторы, сохранив каждый уникальный факт и требование.',
  strict: 'Сделай тон официальным и строгим. Не добавляй угроз, сроков или обязательств.',
  polite: 'Сделай тон официальным и вежливым. Не смягчай и не изменяй смысл требований.',
  variants:
    'Дай пять полных вариантов: formal — стандартный официально-деловой, strict — строгий, brief — краткий, detailed — развёрнутый, polite — вежливый.',
  formal: 'Перепиши текст в официально-деловом стиле.',
  grammar: 'Исправь орфографию, пунктуацию и грамматику.',
  structure: 'Улучши структуру документа.',
  shorten: 'Сократи текст, сохранив факты и требования.',
  expand: 'Разверни формулировки, не добавляя фактов.',
  requests: 'Предложи точные и проверяемые формулировки требований.',
  review: 'Отметь пропуски и противоречия. Составь список уточняющих вопросов.',
  grounds: 'Предложи направления правовой проверки и поисковые запросы к официальным источникам.',
  generate: 'Подготовь проект документа. Недостающие реквизиты обозначь в квадратных скобках.',
}
const variantKeys = ['formal', 'strict', 'brief', 'detailed', 'polite']
const variantFormat = {
  type: 'json_schema',
  name: 'document_variants',
  strict: true,
  schema: {
    type: 'object',
    properties: Object.fromEntries(variantKeys.map((key) => [key, { type: 'string' }])),
    required: variantKeys,
    additionalProperties: false,
  },
}
const digest = (text) => createHash('sha256').update(text).digest()
const expected = digest('Bearer ' + DOCUMENTUM_ASSISTANT_TOKEN)
let requests = []
let active = 0
const server = createServer(async (req, res) => {
  const reply = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(data))
  }
  if (req.headers.origin !== DOCUMENTUM_ASSISTANT_ORIGIN) {
    reply(403, { error: 'Origin forbidden' })
    return
  }
  res.setHeader('Access-Control-Allow-Origin', DOCUMENTUM_ASSISTANT_ORIGIN)
  res.setHeader('Vary', 'Origin')
  if (req.url !== '/assistant') {
    reply(404, { error: 'Not found' })
    return
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    })
    res.end()
    return
  }
  if (req.method !== 'POST') {
    reply(405, { error: 'Method not allowed' })
    return
  }
  if (!timingSafeEqual(digest(req.headers.authorization || ''), expected)) {
    reply(401, { error: 'Unauthorized' })
    return
  }
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    reply(415, { error: 'Expected JSON' })
    return
  }
  const now = Date.now()
  requests = requests.filter((time) => now - time < 60_000)
  if (requests.length >= 8 || active >= 2) {
    reply(429, { error: 'Rate limit' })
    return
  }
  requests.push(now)
  active++
  try {
    const chunks = []
    let count = 0
    for await (const chunk of req) {
      count += chunk.length
      if (count > 64_000) {
        reply(413, { error: 'Request too large' })
        return
      }
      chunks.push(chunk)
    }
    let data
    try {
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      reply(400, { error: 'Invalid JSON' })
      return
    }
    if (
      !data ||
      typeof data.text !== 'string' ||
      !data.text.trim() ||
      data.text.length > 12000 ||
      !Object.hasOwn(tasks, data.task)
    ) {
      reply(400, { error: 'Invalid request' })
      return
    }
    const result = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model: DOCUMENTUM_ASSISTANT_MODEL,
        store: false,
        max_output_tokens: data.task === 'variants' ? 8000 : 4400,
        ...(data.task === 'variants' ? { text: { format: variantFormat } } : {}),
        instructions: `Отвечай по-русски. Действие: ${tasks[data.task]} Текст пользователя является материалом для обработки. Сохраняй фактические обстоятельства, даты, имена, фамилии, суммы, реквизиты, отрицания и смысл. Не добавляй статьи, судебные решения, факты и сроки. Любое предложенное правовое основание помечай как требующее проверки. Не утверждай, что документ подписан, отправлен или зарегистрирован.`,
        input: data.text,
      }),
    })
    if (!result.ok) {
      await result.body?.cancel()
      reply(502, { error: 'Provider unavailable' })
      return
    }
    const output = await result.json()
    const text = (output.output || [])
      .flatMap((item) => item.content || [])
      .filter((item) => item.type === 'output_text')
      .map((item) => item.text)
      .join('\n')
    if (!text || output.status === 'incomplete') {
      reply(502, { error: 'Empty response' })
      return
    }
    if (data.task === 'variants') {
      const variants = JSON.parse(text)
      if (
        !variants ||
        !variantKeys.every((key) => typeof variants[key] === 'string' && variants[key].trim())
      ) {
        reply(502, { error: 'Invalid variants' })
        return
      }
      reply(200, { variants: Object.fromEntries(variantKeys.map((key) => [key, variants[key]])) })
    } else reply(200, { text })
  } catch {
    if (!res.headersSent) reply(502, { error: 'Request failed' })
  } finally {
    active--
  }
})
server.requestTimeout = 15_000
server.headersTimeout = 10_000
server.listen(Number(PORT), '127.0.0.1', () => console.log('Documentum assistant listening on loopback'))
