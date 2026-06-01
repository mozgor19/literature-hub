import { NextResponse } from "next/server"
import { revalidateTag } from "next/cache"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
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

  await supabase
    .from("pending_field_action_approvals")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("id", approval.id)

  const { data: allApprovals } = await supabase
    .from("pending_field_action_approvals")
    .select("status")
    .eq("action_id", actionId)

  const allApproved = (allApprovals ?? []).every((a) => a.status === "approved")

  if (!allApproved) {
    return NextResponse.json({ status: "waiting_for_others" })
  }

  // All approved → execute with central credential (no user token needed)
  const result = await finalizeApprovedAction(actionId)
  if ("error" in result) {
    return NextResponse.json({ error: result.error, details: result.details }, { status: 500 })
  }

  revalidateTag("fields", "max")
  return NextResponse.json({ status: "completed" })
}
