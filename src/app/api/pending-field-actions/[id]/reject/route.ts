import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"

type Params = { params: Promise<{ id: string }> }

export async function POST(_req: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id: actionId } = await params

  const { data: approval } = await supabase
    .from("pending_field_action_approvals")
    .select("id, status")
    .eq("action_id", actionId)
    .eq("approver_id", session.user.id)
    .single()

  if (!approval) return NextResponse.json({ error: "Bu işlem için onay yetkiniz yok" }, { status: 403 })
  if (approval.status !== "pending") return NextResponse.json({ error: "Zaten yanıtlandı" }, { status: 409 })

  // Mark rejection
  await supabase
    .from("pending_field_action_approvals")
    .update({ status: "rejected", updated_at: new Date().toISOString() })
    .eq("id", approval.id)

  // Cancel the action
  const { data: action } = await supabase
    .from("pending_field_actions")
    .update({ status: "rejected", completed_at: new Date().toISOString() })
    .eq("id", actionId)
    .eq("status", "pending") // never overwrite a completed action
    .select("initiated_by")
    .maybeSingle()

  // Notify initiator
  if (action?.initiated_by) {
    await supabase.from("notifications").insert({
      user_id: action.initiated_by,
      type: "field_action_rejected",
      actor_id: session.user.id,
      pending_action_id: actionId,
    })
  }

  return NextResponse.json({ status: "rejected" })
}
