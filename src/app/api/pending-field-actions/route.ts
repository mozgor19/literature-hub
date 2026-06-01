import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"

// GET → pending actions the current user initiated OR needs to approve
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const userId = session.user.id

  // Actions initiated by user (still pending)
  const { data: initiated } = await supabase
    .from("pending_field_actions")
    .select(`
      id, action_type, new_name, status, created_at,
      field:fields!field_id(id, name, parent_id),
      approvals:pending_field_action_approvals(
        id, status, updated_at,
        approver:users!approver_id(id, name, email)
      )
    `)
    .eq("initiated_by", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })

  // Actions the user needs to approve
  const { data: toApprove } = await supabase
    .from("pending_field_action_approvals")
    .select(`
      id, status, updated_at,
      action:pending_field_actions!action_id(
        id, action_type, new_name, status, created_at,
        field:fields!field_id(id, name, parent_id),
        initiator:users!initiated_by(id, name, email)
      )
    `)
    .eq("approver_id", userId)
    .eq("status", "pending")

  return NextResponse.json({
    initiated: initiated ?? [],
    to_approve: (toApprove ?? []).map((a) => ({ approval_row_id: a.id, ...a.action })),
  })
}
