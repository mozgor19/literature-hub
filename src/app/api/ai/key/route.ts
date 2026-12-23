import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { aiClient, aiError, encryptKey } from "@/lib/ai"

// The key itself never leaves the server again: only a hint of its last characters.
export const GET = route(async ({ userId }) => {
  const result = await supabase
    .from("user_ai_keys").select("key_hint, updated_at").eq("user_id", userId).maybeSingle()
  if (result.error) must(result)
  return NextResponse.json({ key: result.data })
})

export const PUT = route(async ({ request, userId }) => {
  const apiKey = text((await jsonBody(request)).api_key, 300)
  if (!apiKey || !/^sk-ant-[\w-]{20,}$/.test(apiKey)) {
    throw new ApiError(400, "Geçerli bir Claude API anahtarı girin (sk-ant-…)")
  }
  try {
    await aiClient(apiKey).models.list({ limit: 1 }) // free request: checks the key
  } catch (err) {
    throw aiError(err)
  }
  must(await supabase
    .from("user_ai_keys")
    .upsert({
      user_id: userId, encrypted_key: encryptKey(apiKey, userId),
      key_hint: `…${apiKey.slice(-4)}`, updated_at: new Date().toISOString(),
    })
    .select("user_id"))
  return NextResponse.json({ ok: true })
})

export const DELETE = route(async ({ userId }) => {
  must(await supabase.from("user_ai_keys").delete().eq("user_id", userId).select("user_id"))
  return NextResponse.json({ ok: true })
})
