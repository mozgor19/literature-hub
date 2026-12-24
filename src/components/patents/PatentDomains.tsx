"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FormDialog } from "@/components/ui/form-dialog"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { DomainMenu } from "./DomainMenu"
import { EmptyState, PageShell } from "@/components/ui/page-shell"

interface Domain { id: string; name: string; slug: string; description: string | null; created_by: string | null; company_count: number; patent_count: number }

export function PatentDomains() {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const { data: domains = [], isLoading, error } = useQuery<Domain[], Error>({
    queryKey: ["patents", "domains"],
    queryFn: () => fetchJson("/api/patents/domains"),
  })

  return (
    <PageShell
      title="Patentler" subtitle="Faaliyet alanlarına göre şirketler, yol haritaları ve patentleri"
      isLoading={isLoading} error={error}
      action={<Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Yeni Alan</Button>}
    >
      {domains.length === 0 ? <EmptyState>Henüz patent alanı yok. İlk alanı ekleyin.</EmptyState> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {domains.map((d) => (
            <div key={d.id} className="relative">
              <Link href={`/patents/${d.slug}`} className="block h-full rounded-xl border bg-card p-4 space-y-1 hover:bg-accent/30 transition-colors">
                <h2 className="font-semibold pr-8">{d.name}</h2>
                {d.description && <p className="text-sm text-muted-foreground line-clamp-2">{d.description}</p>}
                <p className="text-xs text-muted-foreground pt-1">{d.company_count} şirket · {d.patent_count} patent</p>
              </Link>
              <div className="absolute right-2 top-2.5">
                <DomainMenu domain={d} companyCount={d.company_count} patentCount={d.patent_count} />
              </div>
            </div>
          ))}
        </div>
      )}
      {adding && (
        <FormDialog
          title="Yeni Patent Alanı" submitLabel="Ekle" onClose={() => setAdding(false)}
          fields={[
            { name: "name", label: "Alan adı", required: true, placeholder: "Örn: Autonomous Driving" },
            { name: "description", label: "Açıklama", type: "textarea" },
          ]}
          onSubmit={async (values) => {
            await sendJson("/api/patents/domains", "POST", values)
            await queryClient.invalidateQueries({ queryKey: ["patents"] })
          }}
        />
      )}
    </PageShell>
  )
}
