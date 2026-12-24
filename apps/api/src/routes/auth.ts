import { Hono } from 'hono'
import { z } from 'zod'
import { auth } from '@wridhy/db/auth'
import { claimLocalUser, getSetupStatus } from '@wridhy/db/local-account'
import { isTrustedOrigin } from '@wridhy/db/origins'

export const authRoute = new Hono()

authRoute.get('/providers', (c) => {
  return c.json({
    google: Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']),
  })
})

authRoute.get('/setup-status', async (c) => c.json(await getSetupStatus()))

const claimSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8).max(128),
})

// The first signup on an install used without accounts takes over its data
authRoute.post('/sign-up/email', async (c) => {
  // Better Auth lets a request without cookies through from any origin. Here that would let
  // another website take the data, or add a login that stops its owner from claiming it.
  if (!isTrustedOrigin(c.req.raw)) {
    return c.json({ code: 'INVALID_ORIGIN', message: 'Invalid origin' }, 403)
  }
  if (!(await getSetupStatus()).hasExistingData) {
    return auth.handler(c.req.raw)
  }

  const body = claimSchema.safeParse(await c.req.raw.clone().json().catch(() => null))
  if (!body.success) {
    return c.json({ code: 'BAD_REQUEST', message: 'Enter a name, an email and a password of 8 characters or more.' }, 400)
  }
  await claimLocalUser(body.data)
  // If someone else claimed it first, this fails as a wrong password
  return auth.api.signInEmail({
    body: { email: body.data.email, password: body.data.password },
    headers: c.req.raw.headers,
    asResponse: true,
  })
})

authRoute.on(['POST', 'GET'], '/*', (c) => {
  return auth.handler(c.req.raw)
})
