import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from '@playwright/test'

const entry = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const worker = await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8')
const marker = 'обновление проверено'
const updated = entry.replace('</title>', ` — ${marker}</title>`)
const revision = (html) => createHash('md5').update(html).digest('hex')
assert.ok(worker.includes(revision(entry)), 'Текущий HTML включён в precache')
let released = false
const mime = {
  js: 'text/javascript',
  html: 'text/html',
  css: 'text/css',
  png: 'image/png',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
  ttf: 'font/ttf',
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/seed') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<title>Seed</title>')
    return
  }
  if (!/^\/documentum\/(?:[\w.@-]+\/)*[\w.@-]*$/.test(path) || path.includes('..')) {
    res.writeHead(404).end()
    return
  }
  const target = path.slice('/documentum/'.length) || 'index.html'
  try {
    const body =
      target === 'index.html'
        ? released
          ? updated
          : entry
        : target === 'sw.js' && released
          ? worker.replace(revision(entry), revision(updated))
          : await readFile(new URL('../dist/' + target, import.meta.url))
    res.writeHead(200, {
      'Content-Type': mime[target.split('.').at(-1)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : undefined,
)
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url + '/seed')
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('documentum', 10)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          open.result.close()
          resolve(true)
        }
        open.onupgradeneeded = () => {
          const database = open.result
          for (const name of [
            'documents',
            'profiles',
            'settings',
            'custom',
            'contacts',
            'laws',
            'counters',
          ]) {
            const store = database.createObjectStore(name, { keyPath: 'id' })
            if (name === 'documents') {
              store.createIndex('updated', 'updated')
              store.put({
                id: 'legacy',
                templateId: 'free',
                title: 'Сохранённый до обновления',
                category: 'Личные',
                values: {},
                edited: true,
                body: 'Содержимое прежней версии',
                created: 1000,
                updated: 1000,
                status: 'Черновик',
                layout: { font: 'serif', size: 12, margin: 22, line: 1.45, indent: 0, numbered: false },
              })
            }
          }
        }
      }),
  )
  await page.goto(url + '/documentum/')
  const nav = page.locator('.sidebar').getByRole('button', { name: 'Архив', exact: true })
  await nav.click()
  await page.getByRole('button', { name: /Сохранённый до обновления.*Личные/ }).waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  assert.equal(
    await page.evaluate(async () => (await navigator.serviceWorker.ready).scope),
    url + '/documentum/',
  )
  const manifest = await (await context.request.get(url + '/documentum/manifest.webmanifest')).json()
  assert.equal(manifest.scope, './')
  assert.equal(manifest.start_url, './')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'))
  await page.locator('.sidebar').getByRole('button', { name: 'Профиль', exact: true }).click()
  await page.getByText('Версия приложения').waitFor()
  await page.getByRole('button', { name: 'Проверить обновления' }).click()
  await page.getByText('Новых версий нет.').waitFor()
  await nav.click()
  await page.getByRole('button', { name: /Сохранённый до обновления.*Личные/ }).click()
  await page.getByRole('button', { name: 'Редактор', exact: true }).click()
  released = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.getByText('Доступна новая версия', { exact: true }).waitFor()
  assert.ok(!(await page.title()).includes(marker))
  await page.evaluate(() => {
    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'documents') throw new DOMException('Test write failure', 'QuotaExceededError')
      return originalPut.apply(this, args)
    }
    window.addEventListener(
      'test:resume-writes',
      () => {
        IDBObjectStore.prototype.put = originalPut
      },
      { once: true },
    )
  })
  await page.getByRole('textbox', { name: 'Текст документа' }).fill('Черновик сохранён перед обновлением')
  await page.getByRole('button', { name: 'Обновить сейчас' }).click()
  await page.getByRole('alert').filter({ hasText: 'Обновление отложено' }).waitFor()
  assert.ok(!(await page.title()).includes(marker))
  await page.evaluate(() => window.dispatchEvent(new Event('test:resume-writes')))
  await page.getByRole('button', { name: 'Обновить сейчас' }).click()
  await page.waitForFunction((marker) => document.title.includes(marker), marker)
  await context.setOffline(true)
  await page.reload()
  assert.ok((await page.title()).includes(marker))
  await nav.click()
  await page.getByRole('button', { name: /Сохранённый до обновления.*Личные/ }).click()
  await page.locator('main').getByRole('button', { name: 'Предпросмотр', exact: true }).click()
  await page.getByText('Черновик сохранён перед обновлением', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Размещение в подпапке, перенос IndexedDB v1 → v2 и обновление PWA с сохранением данных — OK')
} finally {
  await browser.close()
  server.close()
}
