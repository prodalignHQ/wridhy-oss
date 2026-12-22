import { Hono } from 'hono'
import { db } from '@wridhy/db'
import { statements, transactions, financialAccounts } from '@wridhy/db'
import { eq, and, desc } from 'drizzle-orm'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { getParser, listParsers, StatementPasswordError } from '@wridhy/parsers'
import { authMiddleware, type AuthVariables } from '../middleware/auth.js'
import { importParsedStatement } from '../services/statement-import.service.js'
import { enrichAfterImport } from '../services/enrichment.service.js'
import { findAccessibleAccount } from '../lib/household-accounts.js'
import { decryptSecret, encryptSecret } from '../lib/crypto.js'

export const statementsRoute = new Hono<{
  Variables: AuthVariables
}>()

statementsRoute.use('*', authMiddleware)

// Helper: return a structured error response for statement parse failures
function parseErrorResponse(c: any, err: unknown, fallbackMessage: string) {
  if (err instanceof StatementPasswordError) {
    return c.json(
      {
        success: false,
        error: {
          code: err.reason === 'required' ? 'PASSWORD_REQUIRED' : 'INVALID_PASSWORD',
          message: err.message,
        },
      },
      422
    )
  }
  return c.json(
    {
      success: false,
      error: { code: 'PARSE_ERROR', message: fallbackMessage },
    },
    422
  )
}

// The password saved on an account, if there is one and it can still be decrypted
function savedPdfPassword(account: { pdfPassword: string | null } | null) {
  if (!account?.pdfPassword) return undefined
  try {
    return decryptSecret(account.pdfPassword)
  } catch (err) {
    console.error('Failed to decrypt saved statement password:', err)
    return undefined
  }
}

// ─── GET /v1/statements ───────────────────────────────────────────────────────

const listQuerySchema = z.object({
  accountId: z.string().uuid().optional(),
})

statementsRoute.get('/', zValidator('query', listQuerySchema), async (c) => {
  const householdId = c.get('householdId')
  const { accountId } = c.req.valid('query')

  const conditions = [eq(statements.householdId, householdId)]
  if (accountId) conditions.push(eq(statements.accountId, accountId))

  const data = await db.query.statements.findMany({
    where: and(...conditions),
    orderBy: [desc(statements.importedAt)],
    with: {
      account: {
        columns: { accountName: true, accountType: true, bankName: true, cardLast4: true },
      },
    },
  })

  return c.json({ success: true, data })
})

// ─── POST /v1/statements/preview ──────────────────────────────────────────────

statementsRoute.post('/preview', async (c) => {
  // Parse multipart form body
  const body = await c.req.parseBody()
  const file = body['file']
  const bankId = String(body['bankId'] ?? '').trim()
  const password = typeof body['password'] === 'string' && body['password'] ? body['password'] : undefined
  const accountId = String(body['accountId'] ?? '').trim()
  const savePassword = body['savePassword'] === 'true'

  if (!file || typeof file === 'string') {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Missing file in form data' } },
      400
    )
  }
  if (!bankId) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Missing bankId' } },
      400
    )
  }

  // Get the parser
  const parser = getParser(bankId)
  if (!parser) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: `No parser found for bankId "${bankId}".`,
        },
      },
      400
    )
  }

  // Parse the file buffer
  let buffer: ArrayBuffer
  try {
    buffer = await (file as File).arrayBuffer()
  } catch {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Failed to read uploaded file' } },
      400
    )
  }

  const userId = c.get('userId')
  const householdId = c.get('householdId')
  const account = accountId ? await findAccessibleAccount(householdId, userId, accountId) : null
  const effectivePassword = password ?? savedPdfPassword(account)

  try {
    const parsedTxns = await parser.parse(buffer, effectivePassword ? { password: effectivePassword } : undefined)
    if (parsedTxns.length === 0) {
      console.warn(
        `[Statements] Preview failed: parser "${bankId}" returned 0 transactions for file "${(file as File).name}" (${buffer.byteLength} bytes).`
      )
      return c.json(
        {
          success: false,
          error: {
            code: 'PARSE_ERROR',
            message: 'No transactions found. The file could not be parsed for this account type.',
          },
        },
        422
      )
    }
    if (password && savePassword && account) {
      await db
        .update(financialAccounts)
        .set({ pdfPassword: encryptSecret(password), updatedAt: new Date() })
        .where(and(eq(financialAccounts.id, account.id), eq(financialAccounts.householdId, householdId)))
    }

    return c.json({
      success: true,
      data: parsedTxns.map((t) => ({
        date: t.date.toISOString(),
        description: t.description,
        amount: Math.abs(t.amount),
        type: t.type,
      })),
    })
  } catch (err) {
    console.error('Preview parse error:', err)
    return parseErrorResponse(c, err, 'Failed to parse statement file for preview.')
  }
})

// ─── POST /v1/statements/upload ───────────────────────────────────────────────

statementsRoute.post('/upload', async (c) => {
  const userId = c.get('userId')
  const householdId = c.get('householdId')

  // Parse multipart form body
  const body = await c.req.parseBody()
  const file = body['file']
  const bankId = String(body['bankId'] ?? '').trim()
  const accountId = String(body['accountId'] ?? '').trim()
  const providedStatementMonth = String(body['statementMonth'] ?? '').trim()
  const password = typeof body['password'] === 'string' && body['password'] ? body['password'] : undefined

  if (!file || typeof file === 'string') {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Missing file in form data' } },
      400
    )
  }
  if (!bankId) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Missing bankId' } },
      400
    )
  }
  if (!accountId) {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Missing accountId' } },
      400
    )
  }

  // Verify the account belongs to this household
  const account = await findAccessibleAccount(householdId, userId, accountId)
  if (!account) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Account not found' } },
      404
    )
  }

  // Get the parser
  const parser = getParser(bankId)
  if (!parser) {
    return c.json(
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: `No parser found for bankId "${bankId}". Supported: ${listParsers().map((p) => p.bankId).join(', ')}`,
        },
      },
      400
    )
  }

  // Parse the file buffer
  let buffer: ArrayBuffer
  try {
    buffer = await (file as File).arrayBuffer()
  } catch {
    return c.json(
      { success: false, error: { code: 'BAD_REQUEST', message: 'Failed to read uploaded file' } },
      400
    )
  }

  const effectivePassword = password ?? savedPdfPassword(account)

  let parsedTxns
  try {
    parsedTxns = await parser.parse(buffer, effectivePassword ? { password: effectivePassword } : undefined)
  } catch (err) {
    console.error('Parse error:', err)
    return parseErrorResponse(c, err, 'Failed to parse statement file. Check the file format.')
  }

  const parsedCount = parsedTxns.length

  if (parsedCount === 0) {
    console.warn(
      `[Statements] Upload failed: parser "${bankId}" returned 0 transactions for file "${(file as File).name}" (${buffer.byteLength} bytes).`
    )
    return c.json(
      { success: false, error: { code: 'PARSE_ERROR', message: 'No transactions found in the uploaded file.' } },
      422
    )
  }


  const uploadedFileName = (file as File).name
  const result = await importParsedStatement({
    userId, householdId,
    accountId,
    bankId,
    parsedTxns,
    source: 'manual',
    ...(uploadedFileName ? { fileName: uploadedFileName } : {}),
    ...(providedStatementMonth ? { providedStatementMonth } : {}),
  })

  // Opted-in households get order details for what was just imported
  const enrichment = result.importedCount > 0
    ? await enrichAfterImport({ userId, householdId, ranges: [result.dateRange] })
    : null

  return c.json({
    success: true,
    data: { ...result, enrichment },
  }, 201)
})

// ─── GET /v1/statements/:id/transactions ─────────────────────────────────────

statementsRoute.get('/:id/transactions', async (c) => {
  const householdId = c.get('householdId')
  const statementId = c.req.param('id')

  const statement = await db.query.statements.findFirst({
    where: and(eq(statements.id, statementId), eq(statements.householdId, householdId)),
  })

  if (!statement) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Statement not found' } },
      404
    )
  }

  const rows = await db.query.transactions.findMany({
    where: and(eq(transactions.statementId, statementId), eq(transactions.householdId, householdId)),
    orderBy: [desc(transactions.date), desc(transactions.createdAt), desc(transactions.id)],
    with: {
      category: {
        columns: { id: true, name: true, color: true, icon: true },
      },
    },
  })

  return c.json({ success: true, data: rows })
})

// ─── PATCH /v1/statements/:id ────────────────────────────────────────────────

const updateStatementSchema = z.object({
  statementMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/, 'Invalid month format (expected YYYY-MM or YYYY-MM-DD)'),
})

statementsRoute.patch('/:id', zValidator('json', updateStatementSchema), async (c) => {
  const householdId = c.get('householdId')
  const statementId = c.req.param('id')
  const { statementMonth } = c.req.valid('json')

  const existing = await db.query.statements.findFirst({
    where: and(eq(statements.id, statementId), eq(statements.householdId, householdId)),
  })

  if (!existing) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Statement not found' } },
      404
    )
  }

  const normalizedMonth = `${statementMonth.slice(0, 7)}-01`

  await db
    .update(statements)
    .set({ statementMonth: normalizedMonth })
    .where(and(eq(statements.id, statementId), eq(statements.householdId, householdId)))

  const updated = await db.query.statements.findFirst({
    where: and(eq(statements.id, statementId), eq(statements.householdId, householdId)),
    with: {
      account: {
        columns: { accountName: true, accountType: true, bankName: true, cardLast4: true },
      },
    },
  })

  return c.json({ success: true, data: updated })
})

// ─── DELETE /v1/statements/:id ───────────────────────────────────────────────

statementsRoute.delete('/:id', async (c) => {
  const householdId = c.get('householdId')
  const statementId = c.req.param('id')

  // Verify ownership
  const statement = await db.query.statements.findFirst({
    where: and(eq(statements.id, statementId), eq(statements.householdId, householdId)),
  })

  if (!statement) {
    return c.json(
      { success: false, error: { code: 'NOT_FOUND', message: 'Statement not found' } },
      404
    )
  }

  // Cascade delete: transactions FK has ON DELETE CASCADE for transactionOwners
  // and statementId in transactions is SET NULL on delete — we do a hard delete
  // of the transactions manually first so they don't become orphans
  await db.transaction(async (tx) => {
    // Delete transaction_owners via cascade (transactions FK cascades)
    await tx.delete(transactions).where(eq(transactions.statementId, statementId))
    await tx.delete(statements).where(eq(statements.id, statementId))
  })

  return c.json({ success: true, data: null })
})
