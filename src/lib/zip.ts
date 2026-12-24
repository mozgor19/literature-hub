import { Zip, ZipPassThrough } from "fflate"

export interface ZipEntry { name: string; data: Uint8Array }

/**
 * A ZIP file as a stream. The next entry is only fetched when the reader wants
 * more, so one entry at a time is in memory. Stored uncompressed: PDFs already are.
 */
export function zipStream(entries: AsyncGenerator<ZipEntry>): ReadableStream<Uint8Array> {
  let chunks: Uint8Array[] = []
  const zip = new Zip((err, chunk) => {
    if (err) throw err
    chunks.push(chunk)
  })
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await entries.next()
      if (done) zip.end()
      else {
        const file = new ZipPassThrough(value.name)
        zip.add(file)
        file.push(value.data, true)
      }
      for (const chunk of chunks) controller.enqueue(chunk)
      chunks = []
      if (done) controller.close()
    },
    async cancel() {
      await entries.return(undefined)
    },
  })
}
