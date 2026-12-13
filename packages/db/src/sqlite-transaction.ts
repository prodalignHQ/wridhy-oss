import { AsyncLocalStorage } from 'node:async_hooks'
import { sql } from 'drizzle-orm'

type SqliteDb = {
  run: (query: ReturnType<typeof sql>) => unknown
  transaction: (fn: (tx: any) => unknown) => unknown
}

/**
 * Drizzle's SQLite drivers commit as soon as an async callback returns its promise,
 * so a later failure rolls nothing back. This replaces `db.transaction` with one that
 * waits for the callback before committing.
 *
 * There is one connection, so transactions run one at a time. A callback must only
 * await database calls: anything else lets other requests' queries into the transaction.
 */
export function useAsyncSqliteTransactions(sqliteDb: unknown) {
  const db = sqliteDb as SqliteDb
  const depth = new AsyncLocalStorage<number>()
  let queue: Promise<unknown> = Promise.resolve()

  async function run(level: number, fn: (tx: any) => unknown) {
    const savepoint = sql.raw(`nested_${level}`)
    db.run(level === 0 ? sql`BEGIN IMMEDIATE` : sql`SAVEPOINT ${savepoint}`)
    try {
      const result = await depth.run(level + 1, async () => fn(db))
      db.run(level === 0 ? sql`COMMIT` : sql`RELEASE ${savepoint}`)
      return result
    } catch (err) {
      if (level === 0) {
        db.run(sql`ROLLBACK`)
      } else {
        db.run(sql`ROLLBACK TO ${savepoint}`)
        db.run(sql`RELEASE ${savepoint}`)
      }
      throw err
    }
  }

  db.transaction = (fn) => {
    const level = depth.getStore()
    if (level !== undefined) return run(level, fn)
    const next = queue.then(() => run(0, fn))
    queue = next.catch(() => {})
    return next
  }
}
