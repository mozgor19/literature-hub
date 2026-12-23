"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"

interface Props {
  articleId: string
  citationCount: number | null
  source: string | null
  updatedAt: string | null
}

const SOURCE_LABELS: Record<string, string> = {
  openalex: "OpenAlex",
  "openalex-works": "OpenAlex",
  crossref: "Crossref",
  semanticscholar: "Semantic Scholar",
}

function formatCount(n: number): string {
  return n.toLocaleString("tr-TR")
}

export function CitationRefreshButton({ articleId, citationCount, source, updatedAt }: Props) {
  const [loading, setLoading] = useState(false)
  const [count, setCount] = useState(citationCount)
  const [src, setSrc] = useState(source)
  const router = useRouter()

  const refresh = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/articles/${articleId}/citation`, { method: "POST" })
      const data = await res.json() as { citation_count?: number; citation_count_source?: string; error?: string }
      if (!res.ok) {
        toast.info(data.error ?? "Atıf sayısı alınamadı")
        return
      }
      toast.success(data.citation_count === count ? "Atıf sayısı güncel" : "Atıf sayısı güncellendi")
      setCount(data.citation_count ?? null)
      setSrc(data.citation_count_source ?? null)
      router.refresh()
    } catch {
      toast.error("Atıf sayısı alınamadı")
    } finally {
      setLoading(false)
    }
  }

  // Stored as "openalex-works:W123+W456", one ID per version; older rows hold only the service name.
  const [service, record = ""] = src?.split(":") ?? [""]
  const versions = service === "openalex-works" ? record.split("+").length : 1
  const sourceLabel = SOURCE_LABELS[service] ?? service
  const tooltipText = updatedAt && count !== null
    ? `${sourceLabel}${versions > 1 ? ` · makalenin ${versions} sürümü birlikte` : ""} · ${new Date(updatedAt).toLocaleDateString("tr-TR")}`
    : "Atıf verisi yok"

  return (
    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <Tooltip content={tooltipText}>
        <span className="font-medium text-foreground">
          {count !== null ? `Atıf: ${formatCount(count)}` : "Atıf: —"}
        </span>
      </Tooltip>
      <Tooltip content="Atıf sayısını yenile">
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={refresh}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </Tooltip>
    </div>
  )
}
