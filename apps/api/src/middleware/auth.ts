import { isLocalModeEnv } from '@wridhy/db/compat'
import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { ensureHousehold, type HouseholdRole } from '@wridhy/db/household'
import { auth } from '@wridhy/db/auth'
import { db, isSqlite, users } from '@wridhy/db'
import { ensureLocalUserAndSeed, LOCAL_USER_ID, LOCAL_USER_EMAIL } from '@wridhy/db/local-seed'
import { eq } from 'drizzle-orm'

export type AuthVariables = {
  user: any
  session: any
  /** The login making the request: credentials, connectors, and who entered a row */
  userId: string
  /** The tenant boundary for all shared financial data */
  householdId: string
  /** The person in the household that the logged-in user is */
  memberOwnerId: string
  householdRole: HouseholdRole
}

type AuthEnv = { Variables: AuthVariables }

async function setHousehold(c: Context<AuthEnv>, userId: string) {
  const household = await ensureHousehold(userId)
  c.set('householdId', household.householdId)
  c.set('memberOwnerId', household.memberOwnerId)
  c.set('householdRole', household.role)
}

export const authMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  })

  if (!session) {
    if (isSqlite || isLocalModeEnv()) {
      await ensureLocalUserAndSeed()
      const localUserRow = await db.query.users.findFirst({
        where: eq(users.id, LOCAL_USER_ID),
        columns: { id: true, email: true, name: true, emailVerified: true, image: true },
      })
      const localUser = localUserRow ?? {
        id: LOCAL_USER_ID,
        email: LOCAL_USER_EMAIL,
        name: 'Local User',
        emailVerified: true,
        image: null,
      }
      c.set('user', localUser)
      c.set('session', {
        id: 'local-session',
        userId: LOCAL_USER_ID,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      })
      c.set('userId', LOCAL_USER_ID)
      await setHousehold(c, LOCAL_USER_ID)
      return next()
    }

    return c.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      401
    )
  }

  if (!session.user.emailVerified && !isLocalModeEnv() && !isSqlite) {
    return c.json(
      {
        success: false,
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verify your email before using the app',
        },
      },
      403
    )
  }

  c.set('user', session.user)
  c.set('session', session.session)
  c.set('userId', session.user.id)
  await setHousehold(c, session.user.id)

  await next()
})
