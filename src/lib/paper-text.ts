import { downloadDriveFile } from "@/lib/drive"
import { driveOf, type StoredFile } from "@/lib/storage"
import { parsePdf, WITH_SPACING } from "@/lib/parse-pdf"

/** About 100k tokens: enough for long papers, and a limit on what one question can cost. */
const MAX_CHARS = 400_000
/** Less text than this per page means scanned pages. */
const MIN_CHARS_PER_PAGE = 200
/** The providers accept more, but base64 adds a third and the request must stay manageable. */
const MAX_PDF_BYTES = 15_000_000

export interface Paper {
  /** Empty for a scanned PDF, or one the parser can't open. */
  text: string
  truncated: boolean
  /** The file itself, only when its text could not be read. */
  pdf: Buffer | null
}

export function toPaper(raw: string, pages: number, file: Buffer): Paper {
  const text = raw.replace(/\0/g, "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*\n\s*/g, "\n\n").trim()
  if (text.length < MIN_CHARS_PER_PAGE * Math.max(pages, 1)) {
    return { text: "", truncated: false, pdf: file.length <= MAX_PDF_BYTES ? file : null }
  }
  return { text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS, pdf: null }
}

/** The last few papers, so a follow-up question doesn't download the file again. */
const recent = new Map<string, Promise<Paper>>()
const MAX_RECENT = 5

/** The full text of an article's PDF. */
export function readPaper(stored: StoredFile): Promise<Paper> {
  const driveFileId = stored.drive_file_id
  const known = recent.get(driveFileId)
  if (known) return known

  const paper = driveOf(stored).then((drive) => downloadDriveFile(driveFileId, drive)).then(async (file) => {
    if (!file.subarray(0, 1024).includes("%PDF-")) throw new Error("not a PDF")
    try {
      const { text, numpages } = await parsePdf(file, { ...WITH_SPACING })
      return toPaper(text, numpages, file)
    } catch (error) {
      // This parser is stricter than the AI providers, which may still open the file.
      console.warn(`PDF text extraction failed (Drive ID: ${driveFileId}):`, error instanceof Error ? error.message : error)
      return toPaper("", 1, file)
    }
  })
  recent.set(driveFileId, paper)
  paper.catch(() => recent.delete(driveFileId)) // try again next time
  if (recent.size > MAX_RECENT) recent.delete(recent.keys().next().value!)
  return paper
}
