import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { ensureHousehold, type HouseholdRole } from '@wridhy/db/household'
import { auth } from '@wridhy/db/auth'
import { isLocalInstall } from '@wridhy/db/local-account'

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
    return c.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
      401
    )
  }

  if (!session.user.emailVerified && !isLocalInstall()) {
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
