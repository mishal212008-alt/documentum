import { db, type DocumentRecord } from './store'

type Write = { record: DocumentRecord; pending?: Promise<unknown> }
const writes = new Map<string, Write>()

export async function persistDocument(record: DocumentRecord) {
  const entry: Write = { record }
  writes.set(record.id, entry)
  try {
    entry.pending = db.documents.put(record)
    await entry.pending
    if (writes.get(record.id) === entry) writes.delete(record.id)
  } finally {
    entry.pending = undefined
  }
}

export async function flushDocumentWrites() {
  while (writes.size) {
    await Promise.allSettled([...writes.values()].flatMap(({ pending }) => (pending ? [pending] : [])))
    const failed = [...writes.values()].filter(({ pending }) => !pending)
    await Promise.all(failed.map(({ record }) => persistDocument(record)))
  }
}

export function discardDocumentWrites(id?: string) {
  if (id === undefined) writes.clear()
  else writes.delete(id)
}
