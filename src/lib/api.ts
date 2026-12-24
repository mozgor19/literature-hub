import { NextResponse } from "next/server"
import type { Session } from "next-auth"
import { auth } from "@/auth"
import { isAdmin } from "@/lib/permissions"

/** Throw inside a `route` handler to answer with a JSON error. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

interface Context<P> {
  request: Request
  params: P
  session: Session
  userId: string
  admin: boolean
}

/** Route handler wrapper: requires a session and turns errors into JSON. */
export function route<P = Record<string, never>>(handler: (ctx: Context<P>) => Promise<Response>) {
  return async (request: Request, { params }: { params: Promise<P> }): Promise<Response> => {
    const session = await auth()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    try {
      return await handler({
        request,
        params: await params,
        session,
        userId: session.user.id,
        admin: isAdmin(session.user.email),
      })
    } catch (err) {
      if (err instanceof ApiError) return NextResponse.json({ error: err.message }, { status: err.status })
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, err)
      return NextResponse.json({ error: "Beklenmeyen bir hata oluştu" }, { status: 500 })
    }
  }
}

interface DbError { code?: string; message: string }

/** Unwrap a Supabase result, mapping common Postgres errors to clear messages. */
export function must<T>(result: { data: T; error: DbError | null }): NonNullable<T> {
  const { data, error } = result
  if (error) {
    if (error.code === "PGRST116") throw new ApiError(404, "Kayıt bulunamadı")
    if (error.code === "23505") throw new ApiError(409, "Bu kayıt zaten mevcut")
    if (error.code === "23503") throw new ApiError(409, "Bağlı kayıtlar nedeniyle işlem yapılamadı")
    if (error.code === "22P02") throw new ApiError(400, "Geçersiz kimlik veya değer")
    if (["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(error.code ?? "")) {
      throw new ApiError(503, "Bu özellik için veritabanı migration'ı henüz uygulanmamış")
    }
    throw new Error(error.message)
  }
  if (data === null || data === undefined) throw new ApiError(404, "Kayıt bulunamadı")
  return data as NonNullable<T>
}

/** Parse a JSON object body; anything else is a 400. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Geçersiz istek")
  return body as Record<string, unknown>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value)

/** A list of ids without repeats; missing counts as empty. */
export function idList(value: unknown, max = 100): string[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || !value.every(isUuid) || value.length > max) throw new ApiError(400, "Geçersiz kimlik listesi")
  return [...new Set(value)]
}

/** Trimmed string or null, with a length limit. */
export function text(value: unknown, max = 2000): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (trimmed.length > max) throw new ApiError(400, `Metin çok uzun (en fazla ${max} karakter)`)
  return trimmed || null
}
