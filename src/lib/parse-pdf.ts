import pdf from "pdf-parse"

/**
 * pdf-parse with a plain Uint8Array: given a Node Buffer, it sometimes rejects
 * a valid file with "bad XRef entry". The copy also keeps the caller's bytes intact.
 */
export function parsePdf(file: ArrayBuffer | Uint8Array, options?: pdf.Options) {
  return pdf(new Uint8Array(file) as Buffer, options)
}

interface TextItem { str: string; width: number; transform: number[] }

/**
 * Text of a page with its spacing. By default pdf-parse joins everything on a line,
 * which turns the table cells "39.2" and "1.0" into "39.21.0", and puts exponents on
 * lines of their own; here they become "39.2 1.0" and "10^20".
 */
export function joinTextItems(items: TextItem[]): string {
  let text = ""
  // The end of the previous item, and the height and baseline of the current line.
  let end = 0, size = 0, base = 0, raised = false
  for (const { str, width, transform: [, slope, , height, x, y] } of items) {
    if (!str) continue
    const itemSize = Math.abs(height)
    const rise = y - base
    const smaller = itemSize < size * 0.85
    const sameLine = text !== "" && slope === 0 && x > end - size * 0.5 && Math.abs(rise) < size * (smaller ? 0.7 : 0.2)
    const script = sameLine && smaller && Math.abs(rise) > size * 0.08
    if (!sameLine) {
      if (text) text += "\n"
    } else if (script && !raised && x - end < size * 0.15 && /[\p{L}\p{N})\]]$/u.test(text)) {
      text += rise > 0 ? "^" : "_"
    } else if (x - end > size * 0.12 && !/\s$/.test(text) && !/^\s/.test(str)) {
      text += " "
    }
    text += str
    end = x + width
    raised = script
    if (!script) { size = itemSize; base = y }
  }
  return text
}

/** Options for the full text of a paper. */
export const WITH_SPACING: pdf.Options = {
  pagerender: async (page: { getTextContent: (options: object) => Promise<{ items: TextItem[] }> }) =>
    joinTextItems((await page.getTextContent({ normalizeWhitespace: true, disableCombineTextItems: false })).items),
}
