import { eq } from 'drizzle-orm'
import { db, users, owners } from './index.js'

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000001'
export const LOCAL_USER_EMAIL = 'local@wridhy.internal'

export async function ensureLocalUserAndSeed() {
  try {
    // 1. Check/create local user
    const existingUser = await db.query.users.findFirst({
      where: eq(users.id, LOCAL_USER_ID),
    })

    if (!existingUser) {
      await db.insert(users).values({
        id: LOCAL_USER_ID,
        email: LOCAL_USER_EMAIL,
        name: 'Local User',
        emailVerified: true,
      })

      // Default owner "Self"
      await db.insert(owners).values({
        userId: LOCAL_USER_ID,
        name: 'Self',
        color: 'indigo',
        isDefault: true,
      })
    }
  } catch (err) {
    console.error('Failed to create the local user:', err)
  }
}
