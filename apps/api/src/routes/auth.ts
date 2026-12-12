import { isLocalModeEnv } from '@wridhy/db/compat'
import { Hono } from 'hono'
import { auth } from '@wridhy/db/auth'
import { db, isSqlite, users } from '@wridhy/db'
import { ensureLocalUserAndSeed, LOCAL_USER_ID, LOCAL_USER_EMAIL } from '@wridhy/db/local-seed'
import { eq } from 'drizzle-orm'

export const authRoute = new Hono()

authRoute.get('/providers', (c) => {
  return c.json({
    google: Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']),
  })
})

authRoute.get('/get-session', async (c) => {
  const res = await auth.handler(c.req.raw)
  if (res.ok) {
    const data = (await res.clone().json().catch(() => null)) as any
    if (data?.user && data?.session) {
      return res
    }
  }

  if (isSqlite || isLocalModeEnv()) {
    await ensureLocalUserAndSeed()
    const localUserRow = await db.query.users.findFirst({
      where: eq(users.id, LOCAL_USER_ID),
      columns: { id: true, email: true, name: true, emailVerified: true, image: true },
    })
    return c.json({
      user: localUserRow ?? {
        id: LOCAL_USER_ID,
        email: LOCAL_USER_EMAIL,
        name: 'Local User',
        emailVerified: true,
        image: null,
      },
      session: {
        id: 'local-session',
        userId: LOCAL_USER_ID,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      },
    })
  }

  return res
})

authRoute.on(['POST', 'GET'], '/*', (c) => {
  return auth.handler(c.req.raw)
})
