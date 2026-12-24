import { randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"

const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"])
const MAX_BYTES = 5 * 1024 * 1024 // 5 MB

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const formData = await req.formData()
  const file = formData.get("image") as File | null

  if (!file) return NextResponse.json({ error: "Dosya bulunamadı" }, { status: 400 })
  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "Desteklenmeyen dosya türü (JPEG, PNG, GIF, WebP)" }, { status: 400 })
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Dosya çok büyük (maks 5 MB)" }, { status: 400 })
  }

  // The bucket is public, so the name must not be guessable.
  // Derive the extension from the validated type, not from the client's file name.
  const ext = file.type === "image/jpg" ? "jpg" : file.type.split("/")[1]
  const path = `${session.user.id}/${randomUUID()}.${ext}`

  const buffer = Buffer.from(await file.arrayBuffer())
  const { error } = await supabase.storage
    .from("comment-images")
    .upload(path, buffer, { contentType: file.type, upsert: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: urlData } = supabase.storage.from("comment-images").getPublicUrl(path)
  return NextResponse.json({ url: urlData.publicUrl }, { status: 201 })
}
