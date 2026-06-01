import { NextResponse } from "next/server"
import { revalidateTag } from "next/cache"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"
import {
  buildMoveUpDeletePreview,
  analyzeSubtreeOwnership,
  executeMoveUpDelete,
  createPendingAction,
  expireOverduePendingActions,
} from "@/lib/fieldActions"

type Params = { params: Promise<{ id: string }> }

// GET → dry-run preview
export async function GET(_req: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params

  const { data: field } = await supabase
    .from("fields")
    .select("id, name, parent_id, created_by")
    .eq("id", id)
    .single()
  if (!field) return NextResponse.json({ error: "Alan bulunamadı" }, { status: 404 })

  // Everyone can preview move-up-delete — no canAct guard.

  await expireOverduePendingActions(id)

  const { data: existing } = await supabase
    .from("pending_field_actions")
    .select("id, status")
    .eq("field_id", id)
    .eq("status", "pending")
    .maybeSingle()
  if (existing) {
    return NextResponse.json({ error: "Bu alan için zaten bekleyen bir işlem var", pending_action_id: existing.id }, { status: 409 })
  }

  const preview = await buildMoveUpDeletePreview(id, session.user.id)
  if ("error" in preview) return NextResponse.json({ error: preview.error }, { status: 400 })

  return NextResponse.json({
    ...preview,
    // Admin always executes directly; others need all owners to approve
    can_execute_directly: isAdmin(session.user.email) || preview.otherOwners.length === 0,
  })
}

// POST → execute (or create pending action)
export async function POST(request: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params

  const body = await request.json() as { confirmation?: string }
  if (!body.confirmation) {
    return NextResponse.json({ error: "Yazılı onay gerekli" }, { status: 400 })
  }

  const { data: field } = await supabase
    .from("fields")
    .select("id, name, parent_id, created_by")
    .eq("id", id)
    .single()
  if (!field) return NextResponse.json({ error: "Alan bulunamadı" }, { status: 404 })

  // Everyone can initiate — no canAct guard.

  if (body.confirmation.trim().toUpperCase() !== field.name.toUpperCase()) {
    return NextResponse.json({ error: "Onay metni alan adıyla eşleşmiyor" }, { status: 400 })
  }

  await expireOverduePendingActions(id)

  const { data: existing } = await supabase
    .from("pending_field_actions")
    .select("id")
    .eq("field_id", id)
    .eq("status", "pending")
    .maybeSingle()
  if (existing) {
    return NextResponse.json({ error: "Bu alan için zaten bekleyen bir işlem var", pending_action_id: existing.id }, { status: 409 })
  }

  const ownership = await analyzeSubtreeOwnership(id, session.user.id)

  // Admin always executes directly; own articles only → direct; others' articles → pending
  if (isAdmin(session.user.email) || ownership.otherOwners.length === 0) {
    const result = await executeMoveUpDelete(id, session.user.id)
    if ("error" in result) return NextResponse.json({ error: result.error, details: result.details }, { status: 500 })
    revalidateTag("fields", "max")
    return NextResponse.json({ status: "completed" })
  }

  // Others' articles present → create pending action
  const otherOwnerIds = ownership.otherOwners.map((o) => o.user_id)
  const actionId = await createPendingAction(id, "move_up_delete", session.user.id, null, otherOwnerIds)
  return NextResponse.json({ status: "pending_approval", pending_action_id: actionId }, { status: 202 })
}
