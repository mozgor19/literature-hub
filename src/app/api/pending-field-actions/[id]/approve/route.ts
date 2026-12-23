import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { revalidateFields } from "@/lib/cache"
import { finalizeApprovedAction } from "@/lib/fieldActions"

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

  const { data: action } = await supabase
    .from("pending_field_actions")
    .select("status, expires_at")
    .eq("id", actionId)
    .single()
  if (!action || action.status !== "pending") {
    return NextResponse.json({ error: "Bu işlem artık beklemede değil" }, { status: 409 })
  }
  if (action.expires_at && new Date(action.expires_at) < new Date()) {
    return NextResponse.json({ error: "Bu işlemin onay süresi doldu" }, { status: 410 })
  }

  await supabase
    .from("pending_field_action_approvals")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("id", approval.id)

  const { data: allApprovals, error: approvalsError } = await supabase
    .from("pending_field_action_approvals")
    .select("status")
    .eq("action_id", actionId)

  const allApproved = !approvalsError && !!allApprovals?.length && allApprovals.every((a) => a.status === "approved")

  if (!allApproved) {
    return NextResponse.json({ status: "waiting_for_others" })
  }

  // Claim the action so two simultaneous last approvals cannot both execute it.
  const { data: claimed } = await supabase
    .from("pending_field_actions")
    .update({ status: "approved" })
    .eq("id", actionId)
    .eq("status", "pending")
    .select("id")
  if (!claimed?.length) return NextResponse.json({ status: "waiting_for_others" })

  // All approved → execute with central credential (no user token needed)
  const result = await finalizeApprovedAction(actionId)
  if ("error" in result) {
    return NextResponse.json({ error: result.error, details: result.details }, { status: 500 })
  }

  revalidateFields()
  return NextResponse.json({ status: "completed" })
}
