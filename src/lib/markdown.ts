/**
 * Small Markdown + LaTeX-math parser for user-written text (comments, notes,
 * roadmaps, chat). Text becomes a tree first; the renderers escape everything
 * they emit, so no user HTML or script can reach the page.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "math"; tex: string; display: boolean }
  | { type: "code"; text: string }
  | { type: "strong" | "em"; children: Inline[] }
  | { type: "link"; url: string; children: Inline[] }
  | { type: "image"; url: string; alt: string }

export type Block =
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "math"; tex: string }
  | { type: "code"; text: string }
  | { type: "quote"; children: Block[] }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "rule" }

const MAX_DEPTH = 8

// Repetitions are bounded so hostile input cannot cause quadratic scanning.
// `$...$` follows pandoc: no space inside the dollars, no digit right after,
// so "5$ ile 10$ arası" stays plain text.
const INLINE_RE = new RegExp(
  [
    String.raw`\\(?<escaped>[$*_\x60#])`,
    String.raw`\x60(?<code>[^\x60\n]{1,2000})\x60`,
    String.raw`\$\$(?<display>[^$]{1,4000})\$\$`,
    String.raw`\\\[(?<bracket>[^\n]{1,2000}?)\\\]`,
    String.raw`\\\((?<paren>[^\n]{1,2000}?)\\\)`,
    String.raw`\$(?=[^\s$])(?<dollar>(?:\\.|[^$\n\\]){1,2000})(?<!\s)\$(?!\d)`,
    String.raw`!\[(?<alt>[^\]\n]{0,500})\]\((?<image>https?:\/\/[^\s)>"]{1,2000})\)`,
    String.raw`\[(?<label>[^\]\n]{1,500})\]\((?<href>https?:\/\/[^\s)>"]{1,2000})\)`,
    String.raw`(?<url>https?:\/\/[^\s<>"']{1,2000})`,
    String.raw`\*\*(?=\S)(?<strong>[^\n]{1,2000}?)(?<=\S)\*\*`,
    String.raw`(?<![\w*])\*(?=[^\s*])(?<em>[^*\n]{1,2000})(?<!\s)\*(?![\w*])`,
    String.raw`(?<!\w)_(?=[^\s_])(?<em2>[^_\n]{1,2000})(?<!\s)_(?!\w)`,
  ].join("|"),
  "g"
)

export function parseInline(source: string, depth = 0): Inline[] {
  if (depth > MAX_DEPTH) return [{ type: "text", text: source }]
  const nodes: Inline[] = []
  const pushText = (text: string) => {
    if (!text) return
    const last = nodes[nodes.length - 1]
    if (last?.type === "text") last.text += text
    else nodes.push({ type: "text", text })
  }

  let pos = 0
  for (const match of source.matchAll(INLINE_RE)) {
    const g = match.groups!
    pushText(source.slice(pos, match.index))
    pos = match.index + match[0].length
    const inlineTex = g.paren ?? g.dollar
    const displayTex = g.display ?? g.bracket
    if (g.escaped) pushText(g.escaped)
    else if (g.code) nodes.push({ type: "code", text: g.code })
    else if (displayTex) nodes.push({ type: "math", tex: displayTex.trim(), display: true })
    else if (inlineTex) nodes.push({ type: "math", tex: inlineTex, display: false })
    else if (g.image) nodes.push({ type: "image", url: g.image, alt: g.alt })
    else if (g.href) nodes.push({ type: "link", url: g.href, children: parseInline(g.label, depth + 1) })
    else if (g.url) {
      const url = g.url.replace(/[.,;:!?]+$/, "")
      nodes.push({ type: "link", url, children: [{ type: "text", text: url }] })
      pushText(g.url.slice(url.length))
    }
    else if (g.strong) nodes.push({ type: "strong", children: parseInline(g.strong, depth + 1) })
    else nodes.push({ type: "em", children: parseInline(g.em ?? g.em2, depth + 1) })
  }
  pushText(source.slice(pos))
  return nodes
}

const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])\s+(.*)$/
const MATH_ENV = /^\\begin\{(equation|align|gather|alignat|multline)(\*?)\}/

/** Index of the first line at or after `from` that satisfies `test`, or -1. */
function findLine(lines: string[], from: number, test: (line: string) => boolean): number {
  for (let i = from; i < lines.length; i++) if (test(lines[i])) return i
  return -1
}

export function parseMarkdown(source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n")
  const blocks: Block[] = []
  let paragraph: string[] = []
  // Closing markers that do not occur in the rest of the text: search only once.
  const missing = new Set<string>()
  const closing = (marker: string, from: number) => {
    if (missing.has(marker)) return -1
    const end = findLine(lines, from, (l) => l.trimEnd().endsWith(marker))
    if (end < 0) missing.add(marker)
    return end
  }
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) })
    paragraph = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) { flush(); continue }

    const fence = /^(`{3,}|~{3,})\s*(\w*)/.exec(trimmed)
    if (fence) {
      flush()
      const found = findLine(lines, i + 1, (l) => l.trim() === fence[1])
      const end = found < 0 ? lines.length : found // an unclosed fence runs to the end
      const text = lines.slice(i + 1, end).join("\n")
      blocks.push(fence[2] === "math" ? { type: "math", tex: text } : { type: "code", text })
      i = end
      continue
    }

    const open = trimmed.startsWith("$$") ? "$$" : trimmed.startsWith("\\[") ? "\\[" : null
    if (open) {
      const close = open === "$$" ? "$$" : "\\]"
      const sameLine = trimmed.length >= 4 && trimmed.endsWith(close)
      const end = sameLine ? i : trimmed.slice(2).includes(close) ? -1 : closing(close, i + 1)
      if (end >= 0) {
        flush()
        const tex = lines.slice(i, end + 1).join("\n").trim()
        blocks.push({ type: "math", tex: tex.slice(2, -2).trim() })
        i = end
        continue
      }
    }

    const env = MATH_ENV.exec(trimmed)
    if (env) {
      const marker = `\\end{${env[1]}${env[2]}}`
      const end = trimmed.endsWith(marker) ? i : closing(marker, i + 1)
      if (end >= 0) {
        flush()
        blocks.push({ type: "math", tex: lines.slice(i, end + 1).join("\n").trim() })
        i = end
        continue
      }
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(trimmed)
    if (heading) {
      flush()
      blocks.push({ type: "heading", level: heading[1].length, children: parseInline(heading[2]) })
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) { flush(); blocks.push({ type: "rule" }); continue }

    if (depth < MAX_DEPTH && line.startsWith(">")) {
      flush()
      const next = findLine(lines, i, (l) => !l.startsWith(">"))
      const end = next < 0 ? lines.length : next
      const inner = lines.slice(i, end).map((l) => l.replace(/^>\s?/, "")).join("\n")
      blocks.push({ type: "quote", children: parseMarkdown(inner, depth + 1) })
      i = end - 1
      continue
    }

    const first = depth < MAX_DEPTH ? LIST_ITEM.exec(line) : null
    if (first) {
      flush()
      const ordered = /\d/.test(first[2])
      const items: string[][] = []
      let j = i
      for (; j < lines.length; j++) {
        const item = LIST_ITEM.exec(lines[j])
        if (item && item[1].length === first[1].length) {
          if (/\d/.test(item[2]) !== ordered) break
          items.push([item[3]])
        } else if (/^(\s{2,}|\t)\S/.test(lines[j])) {
          items[items.length - 1].push(lines[j].replace(/^(\t| {1,4})/, ""))
        } else if (!lines[j].trim() && /^(\s{2,}|\t)\S/.test(lines[j + 1] ?? "")) {
          items[items.length - 1].push("")
        } else break
      }
      blocks.push({
        type: "list",
        ordered,
        start: ordered ? parseInt(first[2], 10) : 1,
        items: items.map((item) => parseMarkdown(item.join("\n"), depth + 1)),
      })
      i = j - 1
      continue
    }

    paragraph.push(line)
  }
  flush()
  return blocks
}

/** Whether the text contains math, i.e. whether KaTeX is needed to show it. */
export function hasMath(blocks: Block[]): boolean {
  const inline = (nodes: Inline[]): boolean =>
    nodes.some((n) => n.type === "math" || ("children" in n && inline(n.children)))
  return blocks.some((b) => {
    switch (b.type) {
      case "math": return true
      case "heading": case "paragraph": return inline(b.children)
      case "quote": return hasMath(b.children)
      case "list": return b.items.some(hasMath)
      default: return false
    }
  })
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;")
}

/** Turns TeX into trusted HTML. Without one, the TeX source is shown as text. */
export type MathRenderer = (tex: string, display: boolean) => string

const CODE_CLASS = "rounded bg-muted font-mono text-[0.85em]"

interface RenderOptions {
  math?: MathRenderer
  /**
   * Set to false for AI answers: an image loads by itself, so injected text in
   * an abstract could make the model leak context through its URL. Shown as a link instead.
   */
  images?: boolean
}

function inlineHtml(nodes: Inline[], options: RenderOptions): string {
  const { math = (tex) => escapeHtml(tex), images = true } = options
  return nodes.map((n) => {
    switch (n.type) {
      case "text": return escapeHtml(n.text).replace(/\n/g, "<br>")
      case "math": return math(n.tex, n.display)
      case "code": return `<code class="${CODE_CLASS} px-1 py-0.5">${escapeHtml(n.text)}</code>`
      case "strong": return `<strong>${inlineHtml(n.children, options)}</strong>`
      case "em": return `<em>${inlineHtml(n.children, options)}</em>`
      case "link":
        return `<a href="${escapeHtml(n.url)}" target="_blank" rel="noopener noreferrer" ` +
          `class="text-primary underline hover:opacity-80 break-words">${inlineHtml(n.children, options)}</a>`
      case "image": {
        const url = escapeHtml(n.url)
        if (!images) {
          return `<a href="${url}" target="_blank" rel="noopener noreferrer" ` +
            `class="text-primary underline hover:opacity-80 break-words">${escapeHtml(n.alt || n.url)}</a>`
        }
        return `<img src="${url}" alt="${escapeHtml(n.alt || "görsel")}" data-lightbox="${url}" ` +
          `class="mt-2 max-w-full rounded-lg cursor-zoom-in block" style="max-height:360px;object-fit:contain" />`
      }
    }
  }).join("")
}

const HEADING_CLASS = ["text-lg", "text-base", "text-sm"]

export function renderHtml(blocks: Block[], options: RenderOptions = {}): string {
  const { math = (tex: string) => escapeHtml(tex) } = options
  return blocks.map((b) => {
    switch (b.type) {
      // Headings start at h3: the page itself already uses h1 and h2.
      case "heading":
        return `<h${Math.min(b.level + 2, 6)} class="font-semibold ${HEADING_CLASS[Math.min(b.level, 3) - 1]}">` +
          `${inlineHtml(b.children, options)}</h${Math.min(b.level + 2, 6)}>`
      case "paragraph": return `<p>${inlineHtml(b.children, options)}</p>`
      case "math": return `<div class="overflow-x-auto overflow-y-hidden">${math(b.tex, true)}</div>`
      case "code": return `<pre class="${CODE_CLASS} overflow-x-auto p-3"><code>${escapeHtml(b.text)}</code></pre>`
      case "quote":
        return `<blockquote class="border-l-2 border-border pl-3 text-muted-foreground space-y-2">${renderHtml(b.children, options)}</blockquote>`
      case "list": {
        const items = b.items.map((item) =>
          // A single paragraph needs no <p> wrapper: keeps simple lists tight.
          `<li>${item.map((c) => (c.type === "paragraph" ? inlineHtml(c.children, options) : renderHtml([c], options))).join("")}</li>`
        ).join("")
        return b.ordered
          ? `<ol class="list-decimal pl-5 space-y-1" start="${b.start}">${items}</ol>`
          : `<ul class="list-disc pl-5 space-y-1">${items}</ul>`
      }
      case "rule": return `<hr class="border-border" />`
    }
  }).join("")
}
