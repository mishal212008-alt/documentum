import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from '@playwright/test'
import JSZip from 'jszip'
import { Document, Packer, Paragraph, TextRun } from 'docx'

const temp = await mkdtemp(join(tmpdir(), 'documentum-workflow-'))
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : undefined,
)
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  })
  await context.addInitScript(() => {
    let attempt = 0
    window.SpeechRecognition = class {
      processLocally = false
      start() {
        setTimeout(() => {
          attempt++
          if (attempt === 1) this.onerror?.({ error: 'not-allowed' })
          else
            this.onresult?.({
              resultIndex: 0,
              results: [{ isFinal: true, 0: { transcript: 'Распознанная фраза.' } }],
            })
          this.onend?.()
        })
      }
      stop() {
        this.onend?.()
      }
      abort() {
        this.onend?.()
      }
    }
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on(
    'dialog',
    (dialog) => void dialog.accept(dialog.type() === 'prompt' ? 'копия-документума!' : undefined),
  )
  await page.goto(process.env.APP_URL || 'http://localhost:4173')
  const sidebar = page.locator('.sidebar')
  const main = page.locator('main')
  const nav = async (name) => sidebar.getByRole('button', { name, exact: true }).click()
  const button = (name) => main.getByRole('button', { name, exact: true })
  const capture = async (button, path) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
    await file.saveAs(path)
  }
  await page.getByRole('heading', { name: 'Ваши документы' }).waitFor()
  await nav('Шаблоны')
  await button('Конструктор').click()
  const source = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new TextRun('Справка для '),
                new TextRun({ text: '{{ФИ', bold: true }),
                new TextRun('О}}'),
              ],
            }),
          ],
        },
      ],
    }),
  )
  await main.locator('input[type=file]').setInputFiles({
    name: 'Проверка.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: source,
  })
  await button('Сохранить шаблон').click()
  await page.getByRole('status').filter({ hasText: 'Шаблон сохранён' }).waitFor()
  await nav('Шаблоны')
  await page.getByRole('textbox', { name: 'Поиск шаблонов' }).fill('Проверка')
  await button('Использовать').click()
  await page.getByLabel('ФИО').fill('Ксения')
  await capture(button('Скачать Word'), join(temp, 'styled.docx'))
  const docx = await JSZip.loadAsync(await readFile(join(temp, 'styled.docx')))
  const xml = await docx.file('word/document.xml').async('string')
  assert.match(xml, /Ксения/)
  assert.doesNotMatch(xml, /{{ФИ/)
  assert.match(xml, /<w:b\/>/)
  await button('Редактор').click()
  const editor = page.getByRole('textbox', { name: 'Текст документа' })
  await editor.fill('Форматированный текст')
  await editor.press('Control+a')
  await button('Полужирный').click()
  await editor.press('End')
  await button('Вставить таблицу').click()
  await button('Оформление').click()
  await page.getByLabel('Верхний колонтитул').fill('Организация')
  await page.getByLabel('Нумерация страниц').check()
  await button('Сохранить').click()
  await capture(button('Скачать PDF'), join(temp, 'styled.pdf'))
  const pdfText = execFileSync('pdftotext', [join(temp, 'styled.pdf'), '-'], { encoding: 'utf8' })
  assert.match(pdfText, /Форматированный текст/)
  assert.match(pdfText, /Заголовок/)
  assert.match(pdfText, /Организация/)
  await capture(button('Скачать Word'), join(temp, 'rendered.docx'))
  const rendered = await JSZip.loadAsync(await readFile(join(temp, 'rendered.docx')))
  assert.match(await rendered.file('word/document.xml').async('string'), /<w:tbl>/)
  assert.match(await rendered.file('word/document.xml').async('string'), /<w:b\/>/)
  await button('Сроки').click()
  await page.getByLabel('Срок исполнения').fill('2024-11-01')
  await capture(
    page.getByRole('dialog').getByRole('button', { name: 'Скачать ICS' }),
    join(temp, 'dates.ics'),
  )
  const ics = await readFile(join(temp, 'dates.ics'), 'utf8')
  assert.match(ics, /DTSTART;VALUE=DATE:20241101/)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await nav('Архив')
  await button('Сроки').click()
  await page.getByRole('heading', { name: 'Просроченные' }).waitFor()
  await button('Проверка Срок исполнения · 01.11.2024').waitFor()
  await sidebar.getByRole('button', { name: 'Создать документ', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Создать комплект' }).click()
  await page.getByRole('dialog').getByRole('combobox').selectOption('event')
  await page.getByLabel('Название мероприятия', { exact: true }).fill('Летняя школа')
  await page.getByRole('button', { name: 'Сохранить комплект черновиков' }).click()
  await page.getByRole('status').filter({ hasText: 'Комплект сохранён' }).waitFor()
  await button('Действия: Список участников').click()
  await capture(page.getByRole('button', { name: 'Скачать комплект ZIP' }), join(temp, 'bundle.zip'))
  const bundle = await JSZip.loadAsync(await readFile(join(temp, 'bundle.zip')))
  assert.equal(Object.keys(bundle.files).length, 6)
  const participant = Object.values(bundle.files).find((item) => item.name.includes('Список участников'))
  const participantZip = await JSZip.loadAsync(await participant.async('nodebuffer'))
  assert.match(await participantZip.file('word/document.xml').async('string'), /Летняя школа/)
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await nav('Профиль')
  await button('Справочник').click()
  await button('Новая запись').click()
  await page.getByLabel('Имя или название').fill('Проверочная организация')
  await button('Сохранить запись').click()
  await page.getByText('Проверочная организация', { exact: true }).waitFor()
  await nav('Профиль')
  await button('Законодательство').click()
  await button('Сохранить норму').click()
  await page.getByLabel('Статья или название').fill('Проверка источника')
  await page.getByLabel('Текст нормы').fill('Пользовательская заметка для теста')
  await main.locator('form').getByRole('button', { name: 'Сохранить норму', exact: true }).click()
  await page.getByText('Проверка источника', { exact: true }).waitFor()
  await nav('Профиль')
  await button('Калькуляторы').click()
  await page.getByLabel('Вид расчёта').selectOption('0')
  await page.getByLabel('Начальная дата').fill('2024-02-28')
  await page.getByLabel('Конечная дата').fill('2024-03-01')
  await page.getByText(/Результат: 2 дн/).waitFor()
  await nav('Профиль')
  await button('Защита данных').click()
  await page.getByLabel('Пароль хранилища', { exact: true }).fill('тестовый-пароль!')
  await page.getByLabel('Повторите пароль').fill('тестовый-пароль!')
  await button('Включить шифрование').click()
  await page.getByRole('status').filter({ hasText: 'Шифрование включено' }).waitFor()
  const raw = async () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('documentum')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const database = open.result
            const data = database.transaction(['documents']).objectStore('documents').getAll()
            data.onsuccess = () => {
              database.close()
              resolve(data.result)
            }
            data.onerror = () => reject(data.error)
          }
        }),
    )
  const secured = await raw()
  assert.ok(secured.length >= 7 && secured.every((item) => item.sealed?.data && !item.title))
  await nav('Профиль')
  await capture(button('Скачать шифрованную копию'), join(temp, 'encrypted.json'))
  const encrypted = await readFile(join(temp, 'encrypted.json'), 'utf8')
  assert.equal(JSON.parse(encrypted).format, 'documentum-encrypted')
  assert.doesNotMatch(encrypted, /Проверка|Ксения/)
  await button('Удалить все данные').click()
  await page.getByRole('status').filter({ hasText: 'Локальные данные удалены' }).waitFor()
  assert.equal((await raw()).length, 0)
  await main.locator('input[type=file]').setInputFiles(join(temp, 'encrypted.json'))
  await page.getByRole('status').filter({ hasText: 'Резервная копия восстановлена' }).waitFor()
  assert.ok((await raw()).every((item) => item.sealed?.data && !item.title))
  await button('Защита данных').click()
  await button('Заблокировать').click()
  await page.getByRole('heading', { name: 'Документум заблокирован' }).waitFor()
  await page.getByLabel('Пароль хранилища').fill('неверный')
  await page.getByRole('button', { name: 'Открыть хранилище' }).click()
  await page.getByRole('alert').filter({ hasText: 'Пароль не подошёл' }).waitFor()
  await page.getByLabel('Пароль хранилища').fill('тестовый-пароль!')
  await page.getByRole('button', { name: 'Открыть хранилище' }).click()
  await page.getByRole('heading', { name: 'Ваши документы' }).waitFor()
  await nav('Архив')
  await page.getByText('Проверка', { exact: true }).waitFor()
  await nav('Профиль')
  await button('Защита данных').click()
  await button('Отключить шифрование').click()
  await page.getByRole('status').filter({ hasText: 'Шифрование отключено' }).waitFor()
  assert.ok((await raw()).some((item) => item.title === 'Проверка'))
  const structuralCases = [
    [
      'Организационно-распорядительный документ',
      'Распорядительная часть 1',
      'Назначить ответственного',
      'ПРИКАЗЫВАЮ:',
    ],
    ['Протокол заседания', 'Повестка дня 1', 'Обсудить график', 'Повестка дня'],
    [
      'Судебный процессуальный документ',
      'Обстоятельства',
      'Договор заключён в письменной форме',
      'Обстоятельства',
    ],
  ]
  for (const [template, field, content, heading] of structuralCases) {
    await nav('Шаблоны')
    await main
      .locator('.template-card')
      .filter({ hasText: template })
      .getByRole('button', { name: 'Использовать' })
      .click()
    await page.getByLabel(field, { exact: true }).fill(content)
    await button('Предпросмотр').click()
    await page.locator('.paper').getByText(heading, { exact: true }).waitFor()
    await page.locator('.paper').getByText(content, { exact: false }).last().waitFor()
  }
  await nav('Шаблоны')
  await main
    .locator('.template-card')
    .filter({ hasText: 'Официальное письмо' })
    .getByRole('button', { name: 'Использовать' })
    .click()
  await button('Памятка и примеры').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Ответ на входящее письмо' }).click()
  assert.match(await page.getByLabel('Ссылка на входящее письмо', { exact: true }).inputValue(), /На №/)
  assert.match(await page.getByLabel('Исполнитель и контакты', { exact: true }).inputValue(), /телефон/)
  await nav('Шаблоны')
  await main
    .locator('.template-card')
    .filter({ hasText: 'Протокол заседания' })
    .getByRole('button', { name: 'Использовать' })
    .click()
  await button('Памятка и примеры').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Заседание рабочей группы' }).click()
  await button('Предпросмотр').click()
  await page.locator('.paper').getByText('СЛУШАЛИ', { exact: true }).waitFor()
  await page.locator('.paper').getByText('Итоги голосования', { exact: true }).waitFor()
  await page
    .locator('.paper')
    .getByText(/Секретарь.*____________/)
    .waitFor()
  await nav('Шаблоны')
  await main
    .locator('.template-card')
    .filter({ hasText: 'Универсальный документ' })
    .getByRole('button', { name: 'Использовать' })
    .click()
  await button('Проверить документ').click()
  await page
    .getByRole('dialog')
    .getByText(/включённые блоки без данных/)
    .waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'К заполнению' }).click()
  await button('Редактор').click()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  const smartEditor = page.getByRole('textbox', { name: 'Текст документа', exact: true })
  await smartEditor.fill('Письмо  - "запрос" от 2.3.2026')
  await button('Улучшить текст').click()
  await page.getByRole('button', { name: 'Показать результат' }).click()
  assert.equal(
    await page.getByLabel('Обработанный вариант').inputValue(),
    'Письмо — «запрос» от 02.03.2026',
  )
  assert.match(await smartEditor.innerText(), /2\.3\.2026/)
  await page.getByRole('button', { name: 'Применить изменения' }).click()
  assert.match(await smartEditor.innerText(), /02\.03\.2026/)
  await smartEditor.fill('Иванов Иван Иванович направил письмо')
  await smartEditor.evaluate((editor) => {
    const range = document.createRange()
    const text = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT).nextNode()
    range.setStart(text, 0)
    range.setEnd(text, 'Иванов Иван Иванович'.length)
    const selection = document.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await button('Склонить ФИО').click()
  await page.getByRole('button', { name: 'Просклонять' }).click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role=dialog] input')].some(
      (el) => el.value === 'Иванову Ивану Ивановичу',
    ),
  )
  await page.getByRole('button', { name: 'Применить ФИО' }).click()
  assert.match(await smartEditor.innerText(), /Иванову Ивану Ивановичу направил письмо/)
  await button('Формулировки').click()
  await page.getByRole('button', { name: 'Своя формулировка' }).click()
  await page.getByLabel('Новая формулировка').fill('Просим проверить проект документа.')
  await page.getByRole('button', { name: 'Сохранить формулировку' }).click()
  await page.getByLabel('Поиск формулировок').fill('проект документа')
  await page.getByRole('button', { name: 'В избранное', exact: true }).click()
  await page.getByRole('button', { name: 'Избранное', exact: true }).click()
  await page.getByRole('button', { name: 'Вставить', exact: true }).click()
  assert.match(await smartEditor.innerText(), /Просим проверить проект документа/)
  await context.setOffline(false)
  await button('Диктовка').click()
  await page.getByRole('button', { name: 'Начать диктовку' }).click()
  await page.getByRole('alert').filter({ hasText: 'Нет доступа к микрофону' }).waitFor()
  await page.getByRole('button', { name: 'Начать диктовку' }).click()
  await page.waitForFunction(
    () => document.querySelector('[role=dialog] textarea')?.value === 'Распознанная фраза.',
  )
  await page.getByLabel('Текст для вставки').fill('Ручной ввод вместо диктовки.')
  await page.getByRole('button', { name: 'Вставить текст' }).click()
  assert.match(await smartEditor.innerText(), /Ручной ввод вместо диктовки/)
  assert.deepEqual(errors, [])
  console.log(
    'DOCX-шаблон, редактор, PDF-таблица, колонтитулы, ICS, ZIP, справочники, расчёт, шифрование и блокировка — OK',
  )
} finally {
  await browser.close()
  await rm(temp, { recursive: true, force: true })
}
