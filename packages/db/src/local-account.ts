import { and, eq, ne } from 'drizzle-orm'
import { db, isSqlite, users, accounts, sessions } from './index.js'
import { auth } from './auth.js'
import { isLocalModeEnv } from './compat.js'

/** The login that earlier versions signed everyone in as, without a password. */
export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001'

/** An install on someone's own machine, which has no way to send email. */
export function isLocalInstall(): boolean {
  return isSqlite || isLocalModeEnv()
}

/** Accounts on a local install are never asked to verify an email address. */
export async function prepareLocalInstall() {
  if (!isLocalInstall()) return
  await db.update(users).set({ emailVerified: true }).where(eq(users.emailVerified, false))
}

/** True while the old local user is the only login and still has no way to sign in. */
async function hasUnclaimedLocalUser(): Promise<boolean> {
  const local = await db.query.users.findFirst({ where: eq(users.id, LOCAL_USER_ID), columns: { id: true } })
  if (!local) return false
  const [other, login] = await Promise.all([
    db.query.users.findFirst({ where: ne(users.id, LOCAL_USER_ID), columns: { id: true } }),
    db.query.accounts.findFirst({ where: eq(accounts.userId, LOCAL_USER_ID), columns: { id: true } }),
  ])
  return !other && !login
}

/** A new login, for someone else in the household. Returns null when the email is taken. */
export async function createAccount(input: { name: string; email: string; password: string }): Promise<string | null> {
  const email = input.email.toLowerCase()
  if (await db.query.users.findFirst({ where: eq(users.email, email), columns: { id: true } })) return null
  const ctx = await auth.$context
  const user = await ctx.internalAdapter.createUser({ name: input.name, email, emailVerified: true })
  await setPassword(user.id, input.password)
  return user.id
}

/** What the screens need to know about this install. */
export async function getSetupStatus() {
  if (!isLocalInstall()) return { isLocal: false, needsSetup: false, hasExistingData: false }
  const hasExistingData = await hasUnclaimedLocalUser()
  const anyUser = await db.query.users.findFirst({ columns: { id: true } })
  return { isLocal: true, needsSetup: hasExistingData || !anyUser, hasExistingData }
}

async function setPassword(userId: string, password: string) {
  const ctx = await auth.$context
  const hash = await ctx.password.hash(password)
  const credential = and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential'))
  if (await db.query.accounts.findFirst({ where: credential, columns: { id: true } })) {
    await db.update(accounts).set({ password: hash, updatedAt: new Date() }).where(credential)
    return
  }
  await ctx.internalAdapter.createAccount({ userId, providerId: 'credential', accountId: userId, password: hash })
}

/**
 * The first signup on an install that was used without accounts takes over the local user,
 * so everything already entered stays. Returns false when there is nothing to take over.
 */
export async function claimLocalUser(input: { name: string; email: string; password: string }): Promise<boolean> {
  if (!isLocalInstall() || !(await hasUnclaimedLocalUser())) return false
  await db
    .update(users)
    .set({ name: input.name, email: input.email.toLowerCase(), emailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, LOCAL_USER_ID))
  await setPassword(LOCAL_USER_ID, input.password)
  return true
}

function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process
  stdout.write(question)
  return new Promise((resolve) => {
    let value = ''
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\u0003') process.exit(130)
        if (char === '\r' || char === '\n') {
          stdin.off('data', onData)
          stdin.setRawMode(false)
          stdin.pause()
          stdout.write('\n')
          return resolve(value)
        }
        value = char === '\u007f' || char === '\b' ? value.slice(0, -1) : value + char
      }
    }
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.on('data', onData)
    stdin.resume()
  })
}

/** The `reset-password <email>` command. Signs the person out everywhere. */
export async function resetPasswordCommand(email: string | undefined): Promise<number> {
  const user = email
    ? await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()), columns: { id: true } })
    : undefined

  if (!user) {
    const all = await db.query.users.findMany({ columns: { email: true } })
    console.error(email ? `No account uses ${email}.` : 'Usage: reset-password <email>')
    console.error(`Accounts here: ${all.map((u) => u.email).join(', ') || 'none'}`)
    return 1
  }
  if (!process.stdin.isTTY) {
    console.error('Run this in an interactive terminal (with Docker: docker exec -it).')
    return 1
  }

  const password = await askHidden('New password (8 characters or more): ')
  if (password.length < 8) {
    console.error('The password is too short.')
    return 1
  }
  if ((await askHidden('Type it again: ')) !== password) {
    console.error('The passwords do not match.')
    return 1
  }

  await setPassword(user.id, password)
  await db.delete(sessions).where(eq(sessions.userId, user.id))
  console.log('Password changed. Sign in with the new one.')
  return 0
}
