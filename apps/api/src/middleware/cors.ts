import { getTrustedOrigins } from '@wridhy/db/origins'
import { cors } from 'hono/cors'
import type { MiddlewareHandler } from 'hono'

export const corsMiddleware: MiddlewareHandler = cors({
  origin: (origin, c) => (getTrustedOrigins(c.req.raw).includes(origin) ? origin : null),
  allowHeaders: ['Content-Type', 'Authorization', 'Cookie'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true,
})
