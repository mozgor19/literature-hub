/** Trim a user-entered link and drop script-capable schemes (stored XSS guard). */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  // Browsers ignore control characters and whitespace inside the scheme.
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]/g, "").toLowerCase()
  if (/^(javascript|data|vbscript|file|blob):/.test(compact)) return null
  return value
}

/** Like safeExternalUrl, but only accepts absolute http(s) links. */
export function httpUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim()
  return value && /^https?:\/\/\S+$/i.test(value) ? value : null
}
