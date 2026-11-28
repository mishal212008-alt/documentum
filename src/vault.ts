import Dexie, { type DBCore, type EntityTable } from 'dexie'

type Seal = { iv: string; data: string }
export type VaultConfig = { id: 'key'; salt: string; proof: Seal; timeout: number }
type Encrypted = { id: string; sealed: Seal }
const encoder = new TextEncoder()
const decoder = new TextDecoder()
let key: CryptoKey | undefined

const encode = (bytes: Uint8Array) => {
  let output = ''
  for (let offset = 0; offset < bytes.length; offset += 8192)
    output += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  return btoa(output)
}
const bytes = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
const lockError = () => new Error('Хранилище заблокировано. Откройте приложение с паролем.')
async function derive(password: string, salt: string) {
  const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: bytes(salt) },
    input,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
async function seal(text: string, secret: CryptoKey, context: string): Promise<Seal> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) },
    secret,
    encoder.encode(text),
  )
  return { iv: encode(iv), data: encode(new Uint8Array(data)) }
}
async function unseal(value: Seal, secret: CryptoKey, context: string) {
  const result = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes(value.iv), additionalData: encoder.encode(context) },
    secret,
    bytes(value.data),
  )
  return decoder.decode(result)
}
const requireKey = () => {
  if (!key) throw lockError()
  return key
}
export const lock = () => {
  key = undefined
}
export async function unlock(password: string, config: VaultConfig) {
  try {
    const candidate = await derive(password, config.salt)
    if ((await unseal(config.proof, candidate, 'documentum:vault')) !== 'documentum') throw lockError()
    key = candidate
  } catch {
    throw new Error('Пароль не подошёл')
  }
}
export async function encryptedBackup(text: string, password: string) {
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
  return JSON.stringify({
    format: 'documentum-encrypted',
    version: 1,
    salt,
    content: await seal(text, await derive(password, salt), 'documentum:backup'),
  })
}
export async function decryptBackup(raw: string, password: string) {
  const data = JSON.parse(raw)
  if (
    data?.version !== 1 ||
    typeof data.salt !== 'string' ||
    typeof data.content?.iv !== 'string' ||
    typeof data.content?.data !== 'string'
  )
    throw new Error('Повреждённый формат шифрованной копии')
  try {
    return await unseal(data.content, await derive(password, data.salt), 'documentum:backup')
  } catch {
    throw new Error('Пароль не подошёл или файл повреждён')
  }
}

export function vaultMiddleware(secured: readonly string[]) {
  return {
    stack: 'dbcore' as const,
    name: 'documentum-vault',
    create: (down: DBCore): DBCore =>
      down.schema.tables.some((table) => table.name === 'vault')
        ? {
            ...down,
            transaction(stores, mode, options) {
              return down.transaction(
                stores.some((name) => secured.includes(name)) && !stores.includes('vault')
                  ? [...stores, 'vault']
                  : stores,
                mode,
                options,
              )
            },
            table(name) {
              const table = down.table(name)
              if (!secured.includes(name)) return table
              const meta = down.table('vault')
              const context = (id: string) => `documentum:${name}:${id}`
              const decode = async (row: Encrypted | undefined) => {
                if (!row?.sealed) return row
                const secret = requireKey()
                return JSON.parse(await unseal(row.sealed, secret, context(row.id)))
              }
              return {
                ...table,
                mutate(req) {
                  return meta.get({ trans: req.trans, key: 'key' }).then((config) => {
                    if (!config) return table.mutate(req)
                    const secret = requireKey()
                    if (req.type !== 'add' && req.type !== 'put') return table.mutate(req)
                    const result = Promise.all(
                      req.values.map(async (row) => ({
                        id: row.id,
                        sealed: await seal(JSON.stringify(row), secret, context(row.id)),
                      })),
                    )
                    return Dexie.waitFor(result).then((values) => table.mutate({ ...req, values }))
                  })
                },
                get(req) {
                  return table.get(req).then((row) => (row?.sealed ? Dexie.waitFor(decode(row)) : row))
                },
                getMany(req) {
                  return table
                    .getMany(req)
                    .then((rows) =>
                      rows.some((row) => row?.sealed) ? Dexie.waitFor(Promise.all(rows.map(decode))) : rows,
                    )
                },
                query(req) {
                  return table
                    .query(req)
                    .then((data) =>
                      req.values && data.result.some((row) => row?.sealed)
                        ? Dexie.waitFor(Promise.all(data.result.map(decode))).then((result) => ({ result }))
                        : data,
                    )
                },
              }
            },
          }
        : down,
  }
}
type VaultDB = Dexie & { vault: EntityTable<VaultConfig, 'id'> }
export async function configureVault(
  db: VaultDB,
  tables: readonly string[],
  password: string,
  timeout: number,
) {
  if (password.length < 8) throw new Error('Нужно не менее 8 символов')
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
  const next = await derive(password, salt)
  const config: VaultConfig = {
    id: 'key',
    salt,
    timeout,
    proof: await seal('documentum', next, 'documentum:vault'),
  }
  const prior = key
  try {
    await db.transaction('rw', [db.vault, ...tables.map((name) => db.table(name))], async () => {
      const rows = []
      for (const name of tables) rows.push(await db.table(name).toArray())
      key = next
      await db.vault.put(config)
      for (const [index, name] of tables.entries()) await db.table(name).bulkPut(rows[index])
    })
    return config
  } catch (error) {
    key = prior
    throw error
  }
}
export async function removeVault(db: VaultDB, tables: readonly string[]) {
  await db.transaction('rw', [db.vault, ...tables.map((name) => db.table(name))], async () => {
    const rows = []
    for (const name of tables) rows.push(await db.table(name).toArray())
    await db.vault.delete('key')
    for (const [index, name] of tables.entries()) await db.table(name).bulkPut(rows[index])
  })
  lock()
}
