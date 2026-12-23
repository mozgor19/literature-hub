import { parseMarkdown, type Block, type Inline } from "@/lib/markdown"

const SPECIAL: Record<string, string> = {
  "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
  "&": "\\&", "%": "\\%", "$": "\\$", "#": "\\#", "_": "\\_", "{": "\\{", "}": "\\}",
}

const escapeChars = (s: string) => s.replace(/[\\~^&%$#_{}]/g, (c) => SPECIAL[c])

/** Escape text for LaTeX, keeping commands the author wrote, such as \cite{key}. */
export function escapeTex(source: string): string {
  let out = ""
  let pos = 0
  for (const m of source.matchAll(/\\[a-zA-Z]{1,40}(?:\{[^{}\n]{0,500}\}){1,5}/g)) {
    out += escapeChars(source.slice(pos, m.index)) + m[0]
    pos = m.index + m[0].length
  }
  return out + escapeChars(source.slice(pos))
}

const texUrl = (url: string) => url.replace(/[\\{}]/g, encodeURIComponent).replace(/[%#]/g, "\\$&")

function inlineTex(nodes: Inline[]): string {
  return nodes.map((n) => {
    switch (n.type) {
      case "text": return escapeTex(n.text).replace(/\n/g, "\\\\\n")
      case "math": return n.display ? `\\[${n.tex}\\]` : `$${n.tex}$`
      case "code": return `\\texttt{${escapeChars(n.text)}}`
      case "strong": return `\\textbf{${inlineTex(n.children)}}`
      case "em": return `\\emph{${inlineTex(n.children)}}`
      case "link": return `\\href{${texUrl(n.url)}}{${inlineTex(n.children)}}`
      case "image": return `\\url{${texUrl(n.url)}}`
    }
  }).join("")
}

const SECTIONS = ["section", "subsection", "subsubsection", "paragraph"]

function blockTex(blocks: Block[]): string {
  return blocks.map((b) => {
    switch (b.type) {
      case "heading": return `\\${SECTIONS[Math.min(b.level, 4) - 1]}{${inlineTex(b.children)}}`
      case "paragraph": return inlineTex(b.children)
      // equation/align environments are complete by themselves
      case "math": return b.tex.startsWith("\\begin{") && /^\\begin\{(equation|align|gather|alignat|multline)/.test(b.tex)
        ? b.tex
        : `\\[\n${b.tex}\n\\]`
      case "code": return `\\begin{verbatim}\n${b.text.replaceAll("\\end{verbatim}", "\\end {verbatim}")}\n\\end{verbatim}`
      case "quote": return `\\begin{quote}\n${blockTex(b.children)}\n\\end{quote}`
      case "list": {
        const env = b.ordered ? "enumerate" : "itemize"
        return `\\begin{${env}}\n${b.items.map((i) => `  \\item ${blockTex(i)}`).join("\n")}\n\\end{${env}}`
      }
      case "rule": return "\\bigskip\\hrule\\bigskip"
    }
  }).join("\n\n")
}

/** A complete .tex document made from a Markdown + LaTeX note. */
export function noteToTex(note: { title: string; authors: string; sourceUrl: string | null; body: string }): string {
  return `\\documentclass{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{amsmath,amssymb}
\\usepackage[hidelinks]{hyperref}

\\title{${escapeChars(note.title)}}
\\author{${escapeChars(note.authors)}}
\\date{\\today}

\\begin{document}
\\maketitle
${note.sourceUrl ? `\n\\noindent \\url{${texUrl(note.sourceUrl)}}\n` : ""}
${blockTex(parseMarkdown(note.body))}

\\end{document}
`
}
