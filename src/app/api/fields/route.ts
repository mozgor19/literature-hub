import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { revalidateFields } from "@/lib/cache"
import { ApiError } from "@/lib/api"
import { driveRoot, createDriveFolder } from "@/lib/drive"
import { getCachedFields } from "@/lib/fields-cache"
import type { DBField } from "@/types/database"

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const tree = await getCachedFields()
    return NextResponse.json(tree)
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

/** Create or reuse a single field node. Returns the field row. */
async function findOrCreateField(
  name: string,
  parentId: string | null,
  userId: string
): Promise<DBField> {
  // Collision-safe: reuse an existing field with the same name under the same parent
  let existingQuery = supabase.from("fields").select("*").eq("name", name)
  if (parentId) existingQuery = existingQuery.eq("parent_id", parentId)
  else existingQuery = existingQuery.is("parent_id", null)
  const { data: existing } = await existingQuery.maybeSingle()
  if (existing) return existing

  // Determine Drive parent folder id
  let driveParentId = await driveRoot()
  if (parentId) {
    const { data: parentField } = await supabase
      .from("fields")
      .select("id, name, drive_folder_id")
      .eq("id", parentId)
      .single()
    if (parentField?.drive_folder_id) {
      driveParentId = parentField.drive_folder_id
    } else if (parentField) {
      try {
        const newFolderId = await createDriveFolder(
          parentField.name,
          await driveRoot()
        )
        await supabase.from("fields").update({ drive_folder_id: newFolderId }).eq("id", parentId)
        driveParentId = newFolderId
      } catch (err) {
        console.error("Parent Drive folder creation failed, falling back to root:", err)
      }
    }
  }

  const driveFolderId = await createDriveFolder(name, driveParentId)

  const { data: field, error } = await supabase
    .from("fields")
    .insert({ name, parent_id: parentId, drive_folder_id: driveFolderId, created_by: userId })
    .select("*")
    .single()

  if (error) throw new Error(error.message)
  return field
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json()
  const { name, parent_id } = body as { name: string; parent_id?: string | null }

  if (!name?.trim()) {
    return NextResponse.json({ error: "Alan adı zorunludur" }, { status: 400 })
  }

  const segments = name.split("/").map((s) => s.trim()).filter(Boolean)

  if (segments.length === 0) {
    return NextResponse.json({ error: "Alan adı zorunludur" }, { status: 400 })
  }

  try {
    let currentParentId: string | null = parent_id ?? null
    let lastField: DBField | null = null
    for (const segment of segments) {
      lastField = await findOrCreateField(segment, currentParentId, session.user.id)
      currentParentId = lastField.id
    }
    revalidateFields()
    return NextResponse.json(lastField!, { status: 201 })
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error("Field creation failed:", err)
    return NextResponse.json({ error: "Alan oluşturulamadı" }, { status: 500 })
  }
}
