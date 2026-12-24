import { Readable } from "node:stream"
import { visibleArticles } from "@/lib/access"
import { ApiError, must, route } from "@/lib/api"
import { openDriveFile } from "@/lib/drive"
import { driveOf } from "@/lib/storage"

export const maxDuration = 120

// GET — the PDF itself, for those who may see the article. Private files have no
// other link: they are not shared in Drive.
export const GET = route<{ id: string }>(async ({ params: { id }, userId }) => {
  const article = must(await (await visibleArticles(userId)).select("*").eq("id", id).single())
  const { stream, size } = await driveOf(article)
    .then((drive) => openDriveFile(article.drive_file_id, drive))
    .catch((err) => {
      if (err instanceof ApiError) throw err
      console.error(`Opening a PDF failed (Drive ID: ${article.drive_file_id}):`, err instanceof Error ? err.message : err)
      throw new ApiError(502, "PDF dosyası Drive'dan alınamadı")
    })
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": "application/pdf", // whatever was uploaded: never run it as a page
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${article.title.slice(0, 120)}.pdf`)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      ...(size && { "Content-Length": size }),
    },
  })
})
