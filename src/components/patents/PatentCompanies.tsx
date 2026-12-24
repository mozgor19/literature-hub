"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { FormDialog } from "@/components/ui/form-dialog"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { DomainMenu } from "./DomainMenu"
import { EmptyState, PageShell } from "@/components/ui/page-shell"

interface DomainDetail {
  id: string; name: string; slug: string; description: string | null; created_by: string | null
  companies: Array<{ id: string; name: string; slug: string; logo_url: string | null; summary: string | null; patent_count: number }>
}

export function CompanyLogo({ url, name }: { url: string | null; name: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  return url && url !== broken ? (
    // Logos come from arbitrary hosts, so next/image cannot be used.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={name} referrerPolicy="no-referrer" onError={() => setBroken(url)} className="h-12 w-12 rounded-md border bg-white object-contain p-1 shrink-0" />
  ) : (
    <div className="flex h-12 w-12 items-center justify-center rounded-md bg-muted text-muted-foreground shrink-0">
      <Building2 className="h-5 w-5" />
    </div>
  )
}

export function PatentCompanies({ domainSlug }: { domainSlug: string }) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const { data: domain, isLoading, error } = useQuery<DomainDetail, Error>({
    queryKey: ["patents", "domain", domainSlug],
    queryFn: () => fetchJson(`/api/patents/domains/${encodeURIComponent(domainSlug)}`),
  })

  return (
    <PageShell
      title={domain?.name ?? "Patentler"} subtitle={domain?.description}
      back={{ href: "/patents", label: "Patent Alanları" }}
      isLoading={isLoading} error={error}
      action={domain && (
        <div className="flex items-center gap-1">
          <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Yeni Şirket</Button>
          <DomainMenu
            domain={domain}
            companyCount={domain.companies.length}
            patentCount={domain.companies.reduce((sum, c) => sum + c.patent_count, 0)}
            onDeleted={() => router.replace("/patents")}
          />
        </div>
      )}
    >
      {domain?.companies.length === 0 ? <EmptyState>Bu alanda henüz şirket yok.</EmptyState> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {domain?.companies.map((c) => (
            <Link key={c.id} href={`/patents/${domain.slug}/${c.slug}`} className="flex gap-3 rounded-xl border bg-card p-4 hover:bg-accent/30 transition-colors">
              <CompanyLogo url={c.logo_url} name={c.name} />
              <div className="min-w-0 space-y-1">
                <h2 className="font-semibold truncate">{c.name}</h2>
                {c.summary && <p className="text-sm text-muted-foreground line-clamp-2">{c.summary}</p>}
                <p className="text-xs text-muted-foreground">{c.patent_count} patent</p>
              </div>
            </Link>
          ))}
        </div>
      )}
      {adding && domain && (
        <FormDialog
          title="Yeni Şirket" submitLabel="Ekle" onClose={() => setAdding(false)}
          description={`${domain.name} alanına eklenecek. Başka bir alanda kayıtlı şirket yeniden oluşturulmaz, bu alana bağlanır.`}
          fields={[
            { name: "name", label: "Şirket adı", required: true, placeholder: "Örn: Waymo" },
            { name: "summary", label: "Kısa açıklama", type: "textarea" },
            { name: "logo_url", label: "Logo bağlantısı", type: "url", placeholder: "https://…", hint: "Boş bırakırsanız logo Wikipedia'dan otomatik bulunur." },
          ]}
          onSubmit={async (values) => {
            const company = await sendJson<{ linked_existing: boolean }>("/api/patents/companies", "POST", { ...values, domain_id: domain.id })
            if (company.linked_existing) toast.success("Kayıtlı şirket bu alana bağlandı")
            await queryClient.invalidateQueries({ queryKey: ["patents"] })
          }}
        />
      )}
    </PageShell>
  )
}
