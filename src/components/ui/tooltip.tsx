"use client"

import { cloneElement, useCallback, useEffect, useState } from "react"
import { createPortal } from "react-dom"

interface TooltipProps {
  content: string
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>
  side?: "top" | "bottom"
}

const GAP = 6
/** Smallest distance to the window's edge. */
const EDGE = 8

/**
 * Lightweight tooltip for hover and keyboard focus.
 *
 * It is drawn at the end of <body>, so no card or table can cut it off, and is
 * kept inside the window: shifted sideways, or flipped to the other side.
 */
export function Tooltip({ content, children, side = "top" }: TooltipProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const hide = () => setAnchor(null)

  // Runs before paint, so the tooltip is never seen in the wrong place.
  const place = useCallback((tip: HTMLElement | null) => {
    if (!tip || !anchor) return
    const target = anchor.getBoundingClientRect()
    const { width, height } = tip.getBoundingClientRect()
    const above = target.top - GAP - height
    const below = target.bottom + GAP
    const onTop = side === "top" ? above >= EDGE : below + height > window.innerHeight - EDGE
    const maxLeft = document.documentElement.clientWidth - EDGE - width
    const left = target.left + target.width / 2 - width / 2
    tip.style.left = `${Math.max(EDGE, Math.min(left, maxLeft))}px`
    tip.style.top = `${onTop ? above : below}px`
  }, [anchor, side])

  // The tooltip doesn't follow its anchor, so close it when the page moves.
  useEffect(() => {
    if (!anchor) return
    window.addEventListener("scroll", hide, true)
    window.addEventListener("resize", hide)
    return () => {
      window.removeEventListener("scroll", hide, true)
      window.removeEventListener("resize", hide)
    }
  }, [anchor])

  const wrapped = cloneElement(children, {
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      setAnchor(e.currentTarget)
      children.props.onMouseEnter?.(e)
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      hide()
      children.props.onMouseLeave?.(e)
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      setAnchor(e.currentTarget)
      children.props.onFocus?.(e)
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      hide()
      children.props.onBlur?.(e)
    },
  })

  return (
    <span className="inline-flex">
      {wrapped}
      {anchor && content && createPortal(
        <span
          // A new text has another width: mount again to measure again.
          key={content}
          ref={place}
          role="tooltip"
          className="pointer-events-none fixed left-0 top-0 z-[60] w-max max-w-[min(20rem,calc(100vw-1rem))] rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-sm"
        >
          {content}
        </span>,
        document.body
      )}
    </span>
  )
}
