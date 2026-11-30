import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import JSZip from 'jszip'

const temp = await mkdtemp(join(tmpdir(), 'documentum-automatic-'))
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
  const nav = page.getByRole('navigation', { name: 'Основная навигация' })
  const sheet = page.getByRole('dialog')
  const button = (name) => sheet.getByRole('button', { name, exact: true })
  const composer = async () => {
    await nav.getByRole('button', { name: 'Создать', exact: true }).click()
    await sheet.getByRole('button', { name: /Составить автоматически/ }).click()
  }
  const capture = async (name, path) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()])
    await file.saveAs(path)
  }
  await page.getByRole('heading', { name: 'Ваши документы' }).waitFor()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await composer()
  await sheet.getByLabel('Название мероприятия', { exact: true }).fill('День открытых дверей')
  await sheet.getByLabel('Дата мероприятия', { exact: true }).fill('2027-03-05')
  await sheet.getByLabel('Необходимые действия', { exact: true }).fill('согласовать проведение мероприятия')
  await sheet.getByRole('button', { name: /Вариант формулировки/ }).click()
  await sheet.getByText(/рассмотреть возможность/).waitFor()
  await button('Карточка мероприятия').click()
  await sheet.getByLabel('Место проведения', { exact: true }).fill('Актовый зал')
  await sheet.getByLabel('Время', { exact: true }).fill('13:30')
  await sheet.getByLabel('Участники', { exact: true }).fill('Иванов Иван Иванович\nПетрова Анна Олеговна')
  await button('Сохранить карточку мероприятия').click()
  await button('Дополнительные сведения').click()
  await sheet.getByText('ФИО и должность в дательном падеже', { exact: true }).click()
  await sheet.getByLabel('Должность адресата').fill('Директор техникума')
  await sheet.getByLabel('Фамилия, имя, отчество адресата').fill('Иванов Иван Иванович')
  await button('Подставить в поле «Адресат»').click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role=dialog] textarea')].some((el) =>
      /Директору техникума\s+Иванову Ивану Ивановичу/.test(el.value),
    ),
  )
  await button('Сформировать и посмотреть').click()
  await capture('Word', join(temp, 'memo.docx'))
  await capture('PDF', join(temp, 'memo.pdf'))
  const memo = await JSZip.loadAsync(await readFile(join(temp, 'memo.docx')))
  const memoXml = await memo.file('word/document.xml').async('string')
  assert.match(memoXml, /рассмотреть возможность/)
  assert.match(memoXml, /05\.03\.2027/)
  assert.match(memoXml, /Иванову Ивану Ивановичу/)
  assert.match(memoXml, /w:left="1701"/)
  assert.match(
    execFileSync('pdftotext', [join(temp, 'memo.pdf'), '-'], { encoding: 'utf8' }),
    /День открытых дверей/,
  )
  await button('Создать документ').click()
  await page.getByRole('heading', { name: 'Служебная записка', exact: true }).waitFor()
  await composer()
  await sheet.getByLabel('Вид документа').selectOption('participants')
  await button('Подставить сохранённую карточку').click()
  await button('Сформировать и посмотреть').click()
  await capture('Word', join(temp, 'participants.docx'))
  const roster = await JSZip.loadAsync(await readFile(join(temp, 'participants.docx')))
  assert.match(await roster.file('word/document.xml').async('string'), /Петрова Анна Олеговна/)
  await button('Изменить исходные данные').click()
  await sheet.getByLabel('Вид документа').selectOption('order')
  await sheet
    .getByLabel('Поручение (каждый пункт с новой строки)')
    .fill('подготовить зал\nвыдать материалы')
  await button('Сформировать и посмотреть').click()
  await capture('Word', join(temp, 'order.docx'))
  const order = await JSZip.loadAsync(await readFile(join(temp, 'order.docx')))
  assert.match(await order.file('word/document.xml').async('string'), /ПРИКАЗЫВАЮ:/)
  await button('Изменить исходные данные').click()
  await sheet.getByLabel('Вид документа').selectOption('letter')
  await sheet.getByLabel('Необходимые действия').fill('направить сведения для {{ФИО}}')
  await sheet.getByRole('checkbox', { name: 'Создать несколько однотипных документов' }).check()
  await sheet.getByLabel('Список получателей').fill('Петров Пётр Петрович\nСидорова Мария Олеговна')
  await button('Сформировать и посмотреть').click()
  await capture('Word ZIP', join(temp, 'batch.zip'))
  await capture('PDF ZIP', join(temp, 'batch-pdf.zip'))
  const batch = await JSZip.loadAsync(await readFile(join(temp, 'batch.zip')))
  const names = Object.keys(batch.files)
  assert.equal(names.length, 2)
  const second = await JSZip.loadAsync(await batch.file(names[1]).async('nodebuffer'))
  assert.match(
    await second.file('word/document.xml').async('string'),
    /направить сведения для Сидорова Мария Олеговна/,
  )
  const pdfs = await JSZip.loadAsync(await readFile(join(temp, 'batch-pdf.zip')))
  assert.equal(Object.keys(pdfs.files).filter((name) => name.endsWith('.pdf')).length, 2)
  await button('Сохранить все черновики').click()
  await page.getByText('Сохранено документов: 2', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Служебная записка.*Административные/ }).click()
  await page.getByRole('button', { name: 'Редактор', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'Текст документа', exact: true })
  await editor.fill('Хочу попросить попросить проверить дакумент.')
  const tools = async (action) => {
    await page.getByRole('button', { name: 'Улучшить текст', exact: true }).click()
    await sheet.getByLabel('Действие с текстом').selectOption(action)
    await button('Показать результат').click()
  }
  await tools('spelling')
  await sheet
    .getByRole('status')
    .filter({ hasText: /дакумент.*документ/ })
    .waitFor()
  assert.match(await editor.innerText(), /дакумент/)
  await page.keyboard.press('Escape')
  await editor.fill('Хочу попросить проверить проверить документ.')
  await tools('formal-local')
  assert.equal(await sheet.getByLabel('Обработанный вариант').inputValue(), 'Прошу проверить документ.')
  assert.match(await editor.innerText(), /Хочу попросить/)
  await button('Применить изменения').click()
  assert.equal(await editor.innerText(), 'Прошу проверить документ.')
  assert.deepEqual(errors, [])
  console.log(
    'Офлайн-автоматизация: варианты, склонение, карточка, приказ, список участников, DOCX/PDF/ZIP, локальный словарь и применение правок — OK',
  )
} finally {
  await browser.close()
  await rm(temp, { recursive: true, force: true })
}
