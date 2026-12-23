"use client"

import "katex/dist/katex.min.css"
import { useEffect, useMemo, useState } from "react"
import { hasMath, parseMarkdown, renderHtml, type MathRenderer } from "@/lib/markdown"
import { cn } from "@/lib/utils"

// KaTeX is large: load it once, and only when a text contains math.
let loaded: MathRenderer | null = null
let loading: Promise<MathRenderer> | null = null

function loadMath(): Promise<MathRenderer> {
  loading ??= import("katex").then(({ default: katex }) => {
    loaded = (tex, displayMode) => katex.renderToString(tex, {
      displayMode,
      throwOnError: false, // broken TeX is shown in red instead of failing
      trust: false,
      strict: "ignore",
      maxSize: 20,
      maxExpand: 200,
    })
    return loaded
  }).catch((err) => {
    loading = null // allow another attempt
    throw err
  })
  return loading
}

interface Props {
  text: string
  className?: string
  /** False for AI answers: images become links (see renderHtml). */
  images?: boolean
  onImageClick?: (src: string) => void
}

/** Renders user-written Markdown + LaTeX. The HTML is built from escaped text only. */
export function RichText({ text, className, images = true, onImageClick }: Props) {
  const blocks = useMemo(() => parseMarkdown(text), [text])
  const needsMath = useMemo(() => hasMath(blocks), [blocks])
  const [math, setMath] = useState<MathRenderer | null>(() => loaded)

  useEffect(() => {
    if (!needsMath || math) return
    let cancelled = false
    loadMath()
      .then((renderer) => { if (!cancelled) setMath(() => renderer) })
      .catch((err) => console.error("KaTeX could not be loaded:", err))
    return () => { cancelled = true }
  }, [needsMath, math])

  const html = useMemo(() => renderHtml(blocks, { math: math ?? undefined, images }), [blocks, math, images])

  return (
    <div
      className={cn("text-sm leading-relaxed space-y-2 break-words", className)}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const img = (e.target as HTMLElement).closest<HTMLImageElement>("img[data-lightbox]")
        if (img) onImageClick?.(img.dataset.lightbox!)
      }}
    />
  )
}
