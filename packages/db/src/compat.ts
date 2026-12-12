// Keeps installs made under the app's previous name (MoMoney) working.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Default SQLite location. An existing database at the old location stays in use
 * until one exists at the new location.
 */
export function getDefaultSqlitePath(): string {
  const current = path.join(os.homedir(), '.wridhy', 'wridhy.db')
  const legacy = path.join(os.homedir(), '.momoney', 'momoney.db')
  return !fs.existsSync(current) && fs.existsSync(legacy) ? legacy : current
}

/** True when local mode is switched on, under either the new or the old variable name. */
export function isLocalModeEnv(): boolean {
  return (process.env['WRIDHY_LOCAL_MODE'] ?? process.env['MOMONEY_LOCAL_MODE']) === 'true'
}
