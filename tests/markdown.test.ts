import katex from "katex"
import { describe, expect, it } from "vitest"
import { hasMath, parseMarkdown, renderHtml } from "@/lib/markdown"
import { escapeTex, noteToTex } from "@/lib/tex"

const html = (s: string) => renderHtml(parseMarkdown(s))

describe("markdown safety", () => {
  it.each([
    `<script>alert(1)</script>`,
    `<img src=x onerror=alert(1)>`,
    `[x](javascript:alert(1))`,
    `[x](https://a.b/"onmouseover="alert(1))`,
    `![x" onerror="alert(1)](https://a.b/c.png)`,
    "```\n</code><script>alert(1)</script>\n```",
    `https://a.b/"onclick="alert(1)`,
    `$<img src=x onerror=alert(1)>$`,
    `- <b onclick=x>`,
    `> <iframe src=//evil>`,
  ])("never emits user markup: %s", (source) => {
    const out = html(source)
    const tags = out.match(/<[^>]*>/g) ?? []
    for (const tag of tags) {
      expect(tag).toMatch(/^<\/?(p|br|a|img|code|pre|strong|em|ul|ol|li|blockquote|h\d|hr|div)[\s>/]/)
      // attribute values are quoted; nothing outside them may look like a handler
      expect(tag.replace(/"[^"]*"/g, "")).not.toMatch(/\son\w+\s*=/i)
      expect(tag).not.toMatch(/javascript:/i)
    }
  })

  it("ignores dangerous KaTeX commands", () => {
    const out = katex.renderToString("\\href{javascript:alert(1)}{x}", { trust: false, throwOnError: false })
    expect(out).not.toMatch(/<a[^>]+javascript/)
  })

  it.each(["$", "\\(", "**a", "[a", "`", "_a ", "$$\n", "\\[\n", "\\begin{align}\n", "> ", "- a\n  ", "![", "*a", "$a\\"])(
    "stays fast on repeated %j", (unit) => {
      const start = performance.now()
      html(unit.repeat(Math.floor(50_000 / unit.length)))
      expect(performance.now() - start).toBeLessThan(1500)
    }
  )
})

describe("markdown rendering", () => {
  it("keeps existing comment syntax working", () => {
    expect(html("**kalın** satır\nikinci https://a.b/c.")).toBe(
      `<p><strong>kalın</strong> satır<br>ikinci <a href="https://a.b/c" target="_blank" rel="noopener noreferrer" class="text-primary underline hover:opacity-80 break-words">https://a.b/c</a>.</p>`
    )
    expect(html("![](https://a.b/i.png)")).toContain(`data-lightbox="https://a.b/i.png"`)
  })

  it("tells math from prices and identifiers", () => {
    expect(hasMath(parseMarkdown("$x^2$"))).toBe(true)
    expect(hasMath(parseMarkdown("$$\n\\int x\n$$"))).toBe(true)
    expect(hasMath(parseMarkdown("\\begin{align}\na &= b\n\\end{align}"))).toBe(true)
    expect(hasMath(parseMarkdown("5$ ile 10$ arası, $5 veya $10"))).toBe(false)
    expect(html("snake_case_name ve 2*3*4")).toBe("<p>snake_case_name ve 2*3*4</p>")
  })

  it("does not lose text after an unclosed block", () => {
    expect(html("$$ açık\nson satır")).toContain("son satır")
    expect(html("\\begin{align}\nson satır")).toContain("son satır")
    expect(html("```\nson satır")).toContain("son satır")
  })

  it("nests lists", () => {
    expect(html("1. a\n   - b\n2. c")).toBe(
      `<ol class="list-decimal pl-5 space-y-1" start="1"><li>a<ul class="list-disc pl-5 space-y-1"><li>b</li></ul></li><li>c</li></ol>`
    )
  })
})

describe("tex export", () => {
  it("escapes text but keeps math and commands", () => {
    expect(escapeTex("50% & a_b \\cite{x_1}")).toBe("50\\% \\& a\\_b \\cite{x_1}")
    const tex = noteToTex({ title: "A & B", authors: "X", sourceUrl: "https://a.b/c_d%20e", body: "# G\n\n**k** $a_1$\n\n- m" })
    expect(tex).toContain("\\title{A \\& B}")
    expect(tex).toContain("\\section{G}")
    expect(tex).toContain("\\textbf{k} $a_1$")
    expect(tex).toContain("\\item m")
    expect(tex).toContain("\\url{https://a.b/c_d\\%20e}")
  })
})

describe("AI answers", () => {
  it("never load images by themselves", () => {
    const out = renderHtml(parseMarkdown("- ![x](https://evil.test/?d=secret)\n\n**![](https://evil.test/a)**"), { images: false })
    expect(out).not.toContain("<img")
    expect(out).toContain('href="https://evil.test/?d=secret"')
  })
})
