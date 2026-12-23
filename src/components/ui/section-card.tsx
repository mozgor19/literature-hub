import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

interface Props {
  id?: string
  icon: LucideIcon
  title: string
  /** Shown next to the title, e.g. a count. */
  note?: ReactNode
  action?: ReactNode
  /** Without content only the title bar is shown. */
  children?: ReactNode
}

/** A titled block of a page, with a visible beginning and end. */
export function SectionCard({ id, icon: Icon, title, note, action, children }: Props) {
  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-xl border bg-card">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 bg-muted/50 px-4 py-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          {title}
          {note && <span className="font-normal text-muted-foreground">{note}</span>}
        </h2>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children && <div className="space-y-4 border-t p-4">{children}</div>}
    </section>
  )
}
