import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"

/**
 * Secrets of a user (AI keys, Drive token) are stored encrypted: AES-256-GCM,
 * bound to the user, so a row copied to someone else can't be read.
 */

/** Each kind of secret gets its own key, so one can't be used in place of another. */
type Purpose = "user-ai-keys" | "drive-tokens" | "central-drive"

function encryptionKey(purpose: Purpose): Buffer {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET
  if (!secret) throw new Error("AI_KEY_ENCRYPTION_SECRET or NEXTAUTH_SECRET is required")
  return Buffer.from(hkdfSync("sha256", secret, "literature-hub", purpose, 32))
}

export function encryptKey(plain: string, userId: string, purpose: Purpose = "user-ai-keys"): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(purpose), iv)
  cipher.setAAD(Buffer.from(userId))
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")
}

export function decryptKey(stored: string, userId: string, purpose: Purpose = "user-ai-keys"): string {
  const raw = Buffer.from(stored, "base64")
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(purpose), raw.subarray(0, 12))
  decipher.setAAD(Buffer.from(userId))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
}
