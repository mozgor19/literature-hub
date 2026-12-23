import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { must, route } from "@/lib/api"

// GET — the other members, for choosing who to recommend an article to.
export const GET = route(async ({ userId }) => {
  const users = must(await supabase.from("users").select("id, name, email").neq("id", userId).order("name"))
  return NextResponse.json(users.map((u) => ({ id: u.id, name: u.name ?? u.email })))
})
