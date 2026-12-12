import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function getSecretKey(): Buffer {
  const raw =
    process.env['ENCRYPTION_KEY'] ??
    process.env['BETTER_AUTH_SECRET'] ??
    // Old app name kept on purpose: changing it would make stored tokens unreadable
    'momoney-dev-fallback-secret-change-in-prod'
  return createHash('sha256').update(raw).digest()
}

/** Encrypts a UTF-8 string using AES-256-GCM. Returns `iv:tag:ciphertext` (base64). */
export function encryptSecret(plaintext: string): string {
  const key = getSecretKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

/** Decrypts a string produced by `encryptSecret`. */
export function decryptSecret(payload: string): string {
  const parts = payload.split(':')
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format')
  }
  const [ivB64, tagB64, dataB64] = parts
  const key = getSecretKey()
  const iv = Buffer.from(ivB64!, 'base64')
  const tag = Buffer.from(tagB64!, 'base64')
  const data = Buffer.from(dataB64!, 'base64')

  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()])
  return decrypted.toString('utf8')
}

/** Signs a JSON-serializable state payload with HMAC-SHA256 for OAuth CSRF protection. */
export function signOAuthState(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = createHmac('sha256', getSecretKey()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

/** Verifies and decodes a signed OAuth state token. Returns null if invalid or expired. */
export function verifyOAuthState<T extends Record<string, unknown>>(state: string, maxAgeMs = 15 * 60 * 1000): T | null {
  const parts = state.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null

  const expected = createHmac('sha256', getSecretKey()).update(encoded).digest('base64url')
  const sigBuf = Buffer.from(sig)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & { iat?: number }
    if (typeof parsed.iat === 'number' && Date.now() - parsed.iat > maxAgeMs) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}
