import { useMemo, useState } from 'react'
import { today } from './store'

const types = [
  'Календарные дни',
  'Рабочие дни',
  'Срок',
  'Неустойка',
  'Проценты',
  'Сумма требований',
  'Государственная пошлина',
]
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
const day = 86_400_000
const stamp = (date: string) => Date.parse(date + 'T00:00:00Z')
const isWork = (date: number, excluded: Set<string>) =>
  ![0, 6].includes(new Date(date).getUTCDay()) && !excluded.has(new Date(date).toISOString().slice(0, 10))
export function Calculator({ insert }: { insert?: (value: string) => void }) {
  const [type, setType] = useState(0)
  const [start, setStart] = useState(today())
  const [end, setEnd] = useState(today())
  const [days, setDays] = useState('1')
  const [amount, setAmount] = useState('')
  const [rate, setRate] = useState('')
  const [extras, setExtras] = useState('')
  const [rule, setRule] = useState('')
  const [excluded, setExcluded] = useState('')
  const [work, setWork] = useState(false)
  const [inclusive, setInclusive] = useState(false)
  const [fixed, setFixed] = useState('0')
  const [base, setBase] = useState('0')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const dates = type < 3
  const result = useMemo(() => {
    const begin = stamp(start),
      finish = stamp(end),
      off = new Set(excluded.trim().split(/\s+/))
    const count = Number(days),
      principal = Number(amount),
      percent = Number(rate)
    if (type < 2) {
      const span = (finish - begin) / day
      if (!Number.isFinite(span) || span < 0 || span > 36525) return ''
      let total = span + (inclusive ? 1 : 0)
      if (type === 1) {
        total = 0
        for (let date = begin + (inclusive ? 0 : day); date <= finish; date += day)
          if (isWork(date, off)) total++
      }
      return `${types[type]}: ${start} — ${end}. ${inclusive ? 'Первый день включён.' : 'Первый день исключён, последний включён.'} ${type === 1 ? 'Исключены субботы, воскресенья и введённые даты: ' + (excluded || 'нет') + '. ' : ''}Результат: ${total} дн.`
    }
    if (type === 2) {
      if (!Number.isFinite(begin) || !Number.isInteger(count) || count < 0 || count > 36525 || !days)
        return ''
      let date = begin
      for (let index = 0; index < count; ) {
        date += day
        if (!work || isWork(date, off)) index++
      }
      return `Срок: ${start} + ${count} ${work ? 'рабочих' : 'календарных'} дн. Начальная дата исключена. ${work ? 'Дополнительные исключения: ' + (excluded || 'нет') + '. ' : ''}Результат: ${new Date(date).toISOString().slice(0, 10)}.`
    }
    if (!amount || !Number.isFinite(principal) || principal < 0) return ''
    if (type === 5) {
      const components = extras
        .split(/[\n;]/)
        .map((entry) => entry.trim().replace(',', '.'))
        .filter(Boolean)
      if (components.some((entry) => !Number.isFinite(Number(entry)) || Number(entry) < 0)) return ''
      const total = components.reduce((sum, entry) => sum + Number(entry), principal)
      return `Сумма требований: ${[principal, ...components.map(Number)].map((item) => money.format(item)).join(' + ')} = ${money.format(total)}.`
    }
    if (!rate || !Number.isFinite(percent) || percent < 0) return ''
    if (type === 6) {
      if (
        !rule.trim() ||
        [fixed, base, min, max].some((input) => !Number.isFinite(Number(input)) || Number(input) < 0) ||
        (max && min && Number(max) < Number(min))
      )
        return ''
      const calculation = Number(fixed) + (Math.max(0, principal - Number(base)) * percent) / 100
      const total = Math.max(Number(min) || 0, Math.min(max ? Number(max) : Infinity, calculation))
      return `Государственная пошлина по правилу пользователя: ${fixed} ₽ + max(0, ${principal} ₽ − ${base} ₽) × ${percent} / 100. Ограничения: минимум ${min || 'не задан'}, максимум ${max || 'не задан'}. Результат: ${money.format(total)}. Источник, редакция и условия: ${rule}.`
    }
    if (!days || !Number.isInteger(count) || count < 0) return ''
    const divider = type === 3 ? 1 : 365
    const value = (((principal * percent) / 100) * count) / divider
    return `${types[type]}: ${money.format(principal)} × ${percent} / 100 × ${count}${divider === 365 ? ' / 365' : ''} = ${money.format(value)}. Ставка и период указаны пользователем.${rule ? ' Источник, редакция и условия: ' + rule + '.' : ''}`
  }, [type, start, end, days, amount, rate, extras, rule, excluded, work, inclusive, fixed, base, min, max])
  const numeric = (label: string, value: string, update: (value: string) => void) => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min="0"
        step="any"
        value={value}
        onChange={(event) => update(event.target.value)}
      />
    </label>
  )
  return (
    <div className="panel tool-form">
      <label className="field">
        <span>Вид расчёта</span>
        <select value={type} onChange={(event) => setType(+event.target.value)}>
          {types.map((item, index) => (
            <option value={index} key={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      {dates ? (
        <>
          <label className="field">
            <span>Начальная дата</span>
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          {type < 2 ? (
            <>
              <label className="field">
                <span>Конечная дата</span>
                <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={inclusive}
                  onChange={(event) => setInclusive(event.target.checked)}
                />{' '}
                Включить начальную дату
              </label>
            </>
          ) : (
            <>
              {numeric('Количество дней', days, setDays)}
              <label className="check-row">
                <input type="checkbox" checked={work} onChange={(event) => setWork(event.target.checked)} />{' '}
                Считать рабочие дни
              </label>
            </>
          )}
          {(type === 1 || (type === 2 && work)) && (
            <label className="field">
              <span>Дополнительные нерабочие даты (ГГГГ-ММ-ДД)</span>
              <textarea value={excluded} onChange={(event) => setExcluded(event.target.value)} />
            </label>
          )}
        </>
      ) : (
        <>
          {numeric(type === 6 ? 'Цена иска, ₽' : 'Основная сумма, ₽', amount, setAmount)}
          {type === 5 ? (
            <label className="field">
              <span>Дополнительные суммы, по одной на строку</span>
              <textarea value={extras} onChange={(event) => setExtras(event.target.value)} />
            </label>
          ) : (
            <>
              {numeric(
                type === 3
                  ? 'Ставка в день, %'
                  : type === 4
                    ? 'Годовая ставка, %'
                    : 'Ставка сверх порога, %',
                rate,
                setRate,
              )}
              {type === 6 ? (
                <>
                  {numeric('Фиксированная часть, ₽', fixed, setFixed)}
                  {numeric('Порог, ₽', base, setBase)}
                  {numeric('Минимум, ₽', min, setMin)}
                  {numeric('Максимум, ₽', max, setMax)}
                </>
              ) : (
                numeric('Количество дней', days, setDays)
              )}
              <label className="field">
                <span>Источник, редакция и условия {type === 6 ? '*' : ''}</span>
                <textarea value={rule} onChange={(event) => setRule(event.target.value)} />
              </label>
            </>
          )}
        </>
      )}
      <p className="tool-hint muted">
        {type === 6
          ? 'Введите параметры применимой нормы и проверьте основания для льгот, исключений и иных правил.'
          : type === 1 || type === 2
            ? 'Официальные переносы рабочих и нерабочих дней вводятся вручную.'
            : type === 3 || type === 4
              ? 'Арифметический расчёт с заданной ставкой. Для процентов применяется база 365 дней.'
              : ''}
      </p>
      {result ? (
        <div className="inline-note" aria-live="polite">
          {result}
        </div>
      ) : (
        <p className="muted">Введите корректные исходные данные.</p>
      )}
      {insert && (
        <button
          className="primary"
          style={{ marginTop: 10 }}
          disabled={!result}
          onClick={() => insert(result)}
        >
          Вставить результат
        </button>
      )}
    </div>
  )
}
