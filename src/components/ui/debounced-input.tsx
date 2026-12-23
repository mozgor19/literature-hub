"use client"

import { useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"

interface Props extends Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> {
  value: string
  /** Called once typing pauses (or the input loses focus). */
  onCommit: (value: string) => void
  delay?: number
}

/** Text input that stays responsive and reports its value only after a short pause. */
export function DebouncedInput({ value, onCommit, delay = 300, ...props }: Props) {
  const [text, setText] = useState(value)
  const [synced, setSynced] = useState(value)
  const [focused, setFocused] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commitRef = useRef(onCommit)

  useEffect(() => { commitRef.current = onCommit })
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  // Follow outside changes (clear button, back button), but never while typing.
  if (value !== synced) {
    setSynced(value)
    if (!focused) setText(value)
  }

  const commit = (next: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    commitRef.current(next)
  }

  return (
    <Input
      {...props}
      value={text}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => commit(next), delay)
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false)
        if (timer.current) commit(text)
      }}
    />
  )
}
