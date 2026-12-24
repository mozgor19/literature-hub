import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

interface Props {
  title: string
  subtitle?: string | null
  back?: { href: string; label: string }
  action?: React.ReactNode
  isLoading: boolean
  error: Error | null
  children: React.ReactNode
}

/** Header plus loading and error states shared by the pages that show one thing or a list of things. */
export function PageShell({ title, subtitle, back, action, isLoading, error, children }: Props) {
  return (
    <div className="space-y-6">
      <div>
        {back && (
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3 text-muted-foreground">
            <Link href={back.href}>
              <ArrowLeft className="h-4 w-4" />
              {back.label}
            </Link>
          </Button>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="text-muted-foreground text-sm mt-1">{subtitle}</p>}
          </div>
          {!error && action}
        </div>
      </div>
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      ) : error ? (
        <div className="rounded-lg border py-12 px-4 text-center text-sm text-muted-foreground">{error.message}</div>
      ) : children}
    </div>
  )
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border py-12 px-4 text-center text-sm text-muted-foreground">{children}</div>
}
