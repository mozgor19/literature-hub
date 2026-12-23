import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"

/**
 * GET — called by the schedule in vercel.json. Supabase pauses a free project
 * after a week without database activity; one tiny query keeps it awake.
 *
 * No session is needed: it returns no data. If CRON_SECRET is set, Vercel sends
 * it along and all other callers are refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { error } = await supabase.from("fields").select("id").limit(1)
  if (error) {
    console.error("Keep-alive query failed:", error.message)
    return NextResponse.json({ ok: false }, { status: 503 }) // shows as a failed run in Vercel
  }
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
}
