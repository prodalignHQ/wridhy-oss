import './env.js'

import { serve } from '@hono/node-server'
import { backfillHouseholds } from '@wridhy/db/household'
import { prepareLocalInstall } from '@wridhy/db/local-account'
import { createApiApp } from './app.js'

try {
  await backfillHouseholds()
  await prepareLocalInstall()
} catch (err) {
  console.error('❌ Could not prepare households. If you just upgraded, apply the new schema first:')
  console.error('   pnpm --filter @wridhy/db exec drizzle-kit push')
  throw err
}

const app = createApiApp()

// ─── 404 Handler ─────────────────────────────────────────────────────────────

app.notFound((c) => {
  return c.json(
    { success: false, error: { code: 'NOT_FOUND', message: `Route ${c.req.path} not found` } },
    404
  )
})

// ─── Server ───────────────────────────────────────────────────────────────────

const port = parseInt(process.env['PORT'] ?? '3001', 10)

console.log(`🚀 Wridhy API starting on port ${port}...`)

serve({
  fetch: app.fetch,
  port,
})

console.log(`✅ Wridhy API running at http://localhost:${port}`)
console.log(`   Health check: http://localhost:${port}/health`)
