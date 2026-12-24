import { isLocalModeEnv } from './compat.js'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { db, isSqlite } from './index.js'
import * as schema from './schema.js'
import * as sqliteSchema from './schema.sqlite.js'
import { ensureHousehold } from './household.js'
import { sendEmail } from './email.js'
import { getTrustedOrigins } from './origins.js'

const googleClientId = process.env['GOOGLE_CLIENT_ID']
const googleClientSecret = process.env['GOOGLE_CLIENT_SECRET']

const isLocal = isSqlite || isLocalModeEnv()

export const auth = betterAuth({
  baseURL: process.env['BETTER_AUTH_URL'] ?? process.env['AUTH_BASE_URL'] ?? 'http://localhost:3001',
  trustedOrigins: getTrustedOrigins,
  advanced: {
    database: {
      generateId: 'uuid',
    },
  },
  database: drizzleAdapter(db, {
    provider: isSqlite ? 'sqlite' : 'pg',
    schema: isSqlite ? (sqliteSchema as any) : schema,
    usePlural: true,
  }),
  ...(googleClientId && googleClientSecret
    ? {
        socialProviders: {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        },
      }
    : {}),
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ['google'],
      allowDifferentEmails: false,
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  emailVerification: {
    sendOnSignUp: !isLocal,
    sendOnSignIn: !isLocal,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      try {
        await sendEmail({
          to: user.email,
          subject: 'Verify your Wridhy email',
          text: `Verify your email for Wridhy by visiting this link:\n\n${url}`,
          html: `<p>Verify your email for <strong>Wridhy</strong>.</p><p><a href="${url}">Verify email</a></p><p>${url}</p>`,
        })
      } catch (err) {
        console.warn('Failed to send verification email, continuing:', err)
      }
    },
  },
  databaseHooks: {
    user: {
      create: {
        // No email can be sent from a local install, so there is nothing to verify with
        before: async (user) => ({ data: isLocal ? { ...user, emailVerified: true } : user }),
        after: async (user) => {
          await ensureHousehold(user.id)
        },
      },
    },
  },
})
