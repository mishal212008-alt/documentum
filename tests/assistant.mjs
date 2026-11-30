import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'

const reservation = createServer()
await new Promise((resolve) => reservation.listen(0, '127.0.0.1', resolve))
const { port } = reservation.address()
await new Promise((resolve) => reservation.close(resolve))

const token = 'test-token-for-local-assistant'
const origin = 'https://example.test'
const entry = new URL('../server/assistant.mjs', import.meta.url).href
const fixture = `
globalThis.fetch=async(url,options)=>{
  if(url!=='https://api.openai.com/v1/responses')throw new Error('Unexpected endpoint')
  const request=JSON.parse(options.body)
  if(request.store!==false||request.input!=='Тестовый текст')throw new Error('Unexpected payload')
  const value = request.text?.format?.name === 'document_variants'
    ? JSON.stringify({formal:'Официальный',strict:'Строгий',brief:'Краткий',detailed:'Развёрнутый',polite:'Вежливый'})
    : 'Тестовый ответ'
  return Response.json({output:[{content:[{type:'output_text',text:value}]}]})
}
await import(${JSON.stringify(entry)})
`
const server = spawn(process.execPath, ['--input-type=module', '--eval', fixture], {
  env: {
    ...process.env,
    OPENAI_API_KEY: 'fixture',
    DOCUMENTUM_ASSISTANT_TOKEN: token,
    DOCUMENTUM_ASSISTANT_ORIGIN: origin,
    DOCUMENTUM_ASSISTANT_MODEL: 'fixture',
    PORT: String(port),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exit = once(server, 'exit')
try {
  await Promise.race([
    once(server.stdout, 'data'),
    exit.then(() => {
      throw new Error('Сервер помощника не запустился')
    }),
  ])
  const request = (data, headers = {}) =>
    fetch(`http://127.0.0.1:${port}/assistant`, {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...headers,
      },
      body: JSON.stringify(data),
    })
  assert.equal((await request({}, { Origin: 'https://other.test' })).status, 403)
  assert.equal((await request({}, { Authorization: 'Bearer invalid' })).status, 401)
  assert.equal((await request({ task: 'unsupported', text: 'Тестовый текст' })).status, 400)
  const response = await request({ task: 'formal', text: 'Тестовый текст' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.deepEqual(await response.json(), { text: 'Тестовый ответ' })
  const variants = await request({ task: 'variants', text: 'Тестовый текст' })
  assert.equal(variants.status, 200)
  assert.equal(Object.keys((await variants.json()).variants).length, 5)
  console.log('ИИ-компонент: проверки origin, токена, входных данных и мок-ответа провайдера — OK')
} finally {
  server.kill()
  await exit
}
