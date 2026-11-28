import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import JSZip from 'jszip'

const temp = await mkdtemp(join(tmpdir(), 'documentum-test-'))
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : undefined,
)
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto(process.env.APP_URL || 'http://localhost:4173')
  await page.getByRole('heading', { name: 'Ваши документы' }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  const capture = async (name, path) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name, exact: true }).click(),
    ])
    await file.saveAs(path)
  }
  const nav = page.getByRole('navigation', { name: 'Основная навигация' })
  await nav.getByRole('button', { name: 'Профиль', exact: true }).click()
  await page.getByRole('button', { name: 'Добавить профиль' }).click()
  await page.getByLabel('ФИО').fill('Мария Петрова')
  await page.getByLabel('Должность').fill('Специалист')
  await page.getByRole('button', { name: 'Сохранить профиль' }).click()
  await nav.getByRole('button', { name: 'Создать', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Досудебная претензия/ })
    .click()
  assert.equal(await page.getByLabel('Отправитель').inputValue(), 'Специалист Мария Петрова')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'Заполните:' }).waitFor()
  await page.getByLabel('Адресат').fill('ООО «Ромашка»')
  await page.getByLabel('Фактические обстоятельства').fill('Товар был получен с повреждением.')
  await page.getByLabel('Требования 1').fill('Прошу вернуть уплаченную сумму.')
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click()
  await page.getByText('Товар был получен с повреждением.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'Документ сохранён' }).waitFor()
  await capture('Скачать Word', join(temp, 'test.docx'))
  const xml = await (await JSZip.loadAsync(await readFile(join(temp, 'test.docx'))))
    .file('word/document.xml')
    .async('string')
  assert.match(xml, /Товар был получен с повреждением/)
  await capture('Скачать PDF', join(temp, 'test.pdf'))
  assert.match(
    execFileSync('pdftotext', [join(temp, 'test.pdf'), '-'], { encoding: 'utf8' }),
    /Прошу вернуть уплаченную сумму/,
  )
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await nav.getByRole('button', { name: 'Архив', exact: true }).click()
  await page.getByRole('button', { name: /Досудебная претензия.*Юридические/ }).click()
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click()
  await page.getByText('Товар был получен с повреждением.', { exact: true }).waitFor()
  await capture('Скачать PDF', join(temp, 'offline.pdf'))
  assert.match(
    execFileSync('pdftotext', [join(temp, 'offline.pdf'), '-'], { encoding: 'utf8' }),
    /Мария Петрова/,
  )
  await nav.getByRole('button', { name: 'Профиль', exact: true }).click()
  await capture('Скачать резервную копию', join(temp, 'backup.json'))
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await page.getByRole('status').filter({ hasText: 'Неподдерживаемый формат' }).waitFor()
  await page.locator('main').getByText('Мария Петрова', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Удалить все данные' }).click()
  await page.getByText('Профилей пока нет').waitFor()
  await page.locator('input[type=file]').setInputFiles(join(temp, 'backup.json'))
  await page.getByRole('status').filter({ hasText: 'Резервная копия восстановлена' }).waitFor()
  await page.locator('main').getByText('Мария Петрова', { exact: true }).waitFor()
  await page.setViewportSize({ width: 320, height: 710 })
  await nav.getByRole('button', { name: 'Создать', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Документ произвольной формы/ })
    .click()
  await page
    .getByLabel('Текст документа')
    .fill(Array.from({ length: 155 }, (_, index) => `Строка ${index + 1}`).join('\n'))
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.editor-panel .paper').length > 2)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  console.log(
    'Создание, валидация, профили, предпросмотр, DOCX, выделяемая кириллица PDF, офлайн, перезапуск, резервное копирование и мобильная ширина — OK',
  )
} finally {
  await browser.close()
  await rm(temp, { recursive: true, force: true })
}
