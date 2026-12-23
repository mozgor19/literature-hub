import pdf from "pdf-parse"

/**
 * pdf-parse with a plain Uint8Array: given a Node Buffer, it sometimes rejects
 * a valid file with "bad XRef entry". The copy also keeps the caller's bytes intact.
 */
export function parsePdf(file: ArrayBuffer | Uint8Array, options?: pdf.Options) {
  return pdf(new Uint8Array(file) as Buffer, options)
}
