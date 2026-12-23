import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route } from "@/lib/api"

const TARGETS = {
  field: { column: "field_id", table: "fields" },
  tag: { column: "tag_id", table: "tags" },
  author: { column: "author_id", table: "authors" },
} as const

export const GET = route(async ({ userId }) => {
  const rows = must(await supabase
    .from("subscriptions").select("id, field_id, tag_id, author_id")
    .eq("user_id", userId).order("created_at"))
  const nameById = new Map<string, string>()
  await Promise.all(Object.values(TARGETS).map(async ({ column, table }) => {
    const ids = rows.map((r) => r[column]).filter((id): id is string => !!id)
    if (ids.length === 0) return
    const { data } = await supabase.from(table).select("id, name").in("id", ids)
    data?.forEach((item) => nameById.set(item.id, item.name))
  }))
  return NextResponse.json(rows.map((r) => {
    const type = r.field_id ? "field" : r.tag_id ? "tag" : "author"
    const targetId = (r.field_id ?? r.tag_id ?? r.author_id)!
    return { id: r.id, type, target_id: targetId, name: nameById.get(targetId) ?? "?" }
  }))
})

// POST { type: "field" | "tag" | "author", target_id }
export const POST = route(async ({ request, userId }) => {
  const { type, target_id } = await jsonBody(request)
  const target = typeof type === "string" && Object.hasOwn(TARGETS, type)
    ? TARGETS[type as keyof typeof TARGETS]
    : null
  if (!target || typeof target_id !== "string") throw new ApiError(400, "Geçersiz abonelik")
  const row: { user_id: string; field_id?: string; tag_id?: string; author_id?: string } = { user_id: userId }
  row[target.column] = target_id
  must(await supabase
    .from("subscriptions")
    .upsert(row, { onConflict: `user_id,${target.column}` })
    .select("id"))
  return NextResponse.json({ ok: true }, { status: 201 })
})

// DELETE ?id=
export const DELETE = route(async ({ request, userId }) => {
  const id = new URL(request.url).searchParams.get("id")
  if (!id) throw new ApiError(400, "id zorunludur")
  must(await supabase.from("subscriptions").delete().eq("id", id).eq("user_id", userId).select("id"))
  return NextResponse.json({ ok: true })
})
