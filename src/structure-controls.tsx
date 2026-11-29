import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Settings2, Trash2 } from 'lucide-react'
import { documentTitles, memoExamples, type DocumentBlock } from './structure'

export function DocumentTitle({ title, change }: { title: string; change: (title: string) => void }) {
  const [custom, setCustom] = useState(!documentTitles.includes(title))
  return (
    <>
      <label className="field">
        <span>Название документа</span>
        <select
          aria-label="Название документа"
          value={custom ? '' : title}
          onChange={(event) => {
            setCustom(!event.target.value)
            change(event.target.value)
          }}
        >
          {documentTitles.map((item) => (
            <option key={item}>{item}</option>
          ))}
          <option value="">Произвольное название</option>
        </select>
      </label>
      {custom && (
        <label className="field">
          <span>Своё название</span>
          <input value={title} onChange={(event) => change(event.target.value)} />
        </label>
      )}
    </>
  )
}

export function StructureControls({
  items,
  change,
}: {
  items: DocumentBlock[]
  change: (items: DocumentBlock[]) => void
}) {
  const [open, setOpen] = useState(false)
  const patch = (id: string, changeItem: Partial<DocumentBlock>) =>
    change(items.map((item) => (item.id === id ? { ...item, ...changeItem } : item)))
  const move = (index: number, offset: number) => {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + offset, 0, item)
    change(next)
  }
  return (
    <>
      <button className="secondary small" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Settings2 size={17} /> Структура документа
      </button>
      {open && (
        <div className="sheet-list">
          {items.map((item, index) => (
            <div key={item.id}>
              <div className="order-row">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(event) => patch(item.id, { enabled: event.target.checked })}
                  />
                  {item.label}
                </label>
                <span />
                <button
                  className="icon-button"
                  disabled={index === 0}
                  aria-label={`Выше: ${item.label}`}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  className="icon-button"
                  disabled={index === items.length - 1}
                  aria-label={`Ниже: ${item.label}`}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={16} />
                </button>
                {item.id.startsWith('custom-') && (
                  <button
                    className="icon-button"
                    aria-label={`Удалить: ${item.label}`}
                    onClick={() => change(items.filter((block) => block.id !== item.id))}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
              {item.id.startsWith('custom-') && (
                <label className="field">
                  <span>Название блока</span>
                  <input
                    value={item.label}
                    onChange={(event) =>
                      patch(item.id, {
                        label: event.target.value,
                        fields: [{ ...item.fields[0], label: event.target.value || 'Свой текст' }],
                      })
                    }
                  />
                </label>
              )}
            </div>
          ))}
          <button
            onClick={() => {
              const id = 'custom-' + crypto.randomUUID()
              change([
                ...items,
                {
                  id,
                  label: 'Свой текстовый блок',
                  enabled: true,
                  caption: true,
                  fields: [{ id, label: 'Свой текстовый блок', type: 'long' }],
                },
              ])
            }}
          >
            <Plus size={16} /> Добавить текстовый блок
          </button>
        </div>
      )}
    </>
  )
}

export function MemoExamples({ apply }: { apply: (text: string) => void }) {
  const [selected, select] = useState('')
  return (
    <div className="button-row">
      <label className="field">
        <span>Примеры служебных записок</span>
        <select
          aria-label="Примеры служебных записок"
          value={selected}
          onChange={(event) => select(event.target.value)}
        >
          <option value="">Выбрать пример</option>
          {memoExamples.map((example, index) => (
            <option key={example.label} value={index}>
              {example.label}
            </option>
          ))}
        </select>
      </label>
      <button
        className="secondary small"
        disabled={selected === ''}
        onClick={() => apply(memoExamples[Number(selected)].text)}
      >
        Вставить пример
      </button>
    </div>
  )
}
