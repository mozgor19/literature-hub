"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { aiDate, type AiHistoryPage, type AiTurn } from "@/components/ai/useAiHistory"
import { ChevronDown, ChevronUp, ExternalLink, FileText, FolderInput, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { AiPicker } from "@/components/ai/AiPicker"
import { Button } from "@/components/ui/button"
import { FormDialog, type FormField } from "@/components/ui/form-dialog"
import { Input } from "@/components/ui/input"
import { RichText } from "@/components/ui/rich-text"
import { Tooltip } from "@/components/ui/tooltip"
import { errorMessage, fetchJson, sendJson } from "@/lib/fetch-json"
import { cn, formatDate } from "@/lib/utils"
import type { PatentCompanyRow, PatentRow, PatentSubdomainRow } from "@/types/database"
import { CompanyLogo } from "./PatentCompanies"
import { EmptyState, PageShell } from "@/components/ui/page-shell"

interface CompanyDetail {
  company: Pick<PatentCompanyRow, "id" | "name" | "slug" | "logo_url" | "summary" | "roadmap_content" | "created_by">
  domain: { id: string; name: string; slug: string }
  subdomains: Array<Pick<PatentSubdomainRow, "id" | "name" | "description" | "created_by">>
  patents: PatentRow[]
}

type OpenDialog =
  | { type: "company" } | { type: "roadmap"; draft?: string } | { type: "subdomain" } | { type: "rename"; id: string; name: string }
  | { type: "add" } | { type: "edit" | "move"; patent: PatentRow }

const LONG_ROADMAP = 1200
const UNGROUPED = "ungrouped"

export function PatentCompany({ domainSlug, companySlug }: { domainSlug: string; companySlug: string }) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const { data: session } = useSession()
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [group, setGroup] = useState("")
  const [q, setQ] = useState("")

  const { data, isLoading, error } = useQuery<CompanyDetail, Error>({
    queryKey: ["patents", "company", domainSlug, companySlug],
    queryFn: () => fetchJson(
      `/api/patents/companies/${encodeURIComponent(companySlug)}?domain=${encodeURIComponent(domainSlug)}`
    ),
  })
  const companyId = data?.company.id
  const { data: drafts } = useQuery<AiHistoryPage, Error>({
    queryKey: ["ai-history", "company", companyId],
    queryFn: () => fetchJson(`/api/ai/history?company_id=${companyId}`),
    enabled: !!companyId,
    retry: false,
  })
  const openDraft = async (chatId: string) => {
    try {
      const [turn] = await fetchJson<AiTurn[]>(`/api/ai/history/${chatId}`)
      setDialog({ type: "roadmap", draft: turn.answer })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Taslak açılamadı")
    }
  }
  const refresh = () => Promise.all(["patents", "activity-log"].map((key) =>
    queryClient.invalidateQueries({ queryKey: [key] })
  ))
  const canManage = (ownerId: string | null) =>
    !!session?.user && (session.user.isAdmin || (ownerId !== null && ownerId === session.user.id))

  const remove = async (url: string, question: string) => {
    if (!confirm(question)) return
    try {
      await sendJson(url, "DELETE")
      toast.success("Silindi")
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Silinemedi")
    }
  }

  const draftRoadmap = async () => {
    setDrafting(true)
    try {
      const { draft } = await sendJson<{ draft: string }>(`/api/patents/companies/${companySlug}/roadmap-draft`, "POST")
      setDialog({ type: "roadmap", draft })
      void queryClient.invalidateQueries({ queryKey: ["ai-history"] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Taslak hazırlanamadı")
    } finally {
      setDrafting(false)
    }
  }

  const removeCompany = async () => {
    const contents = patents.length > 0 ? ` ${patents.length} patent Drive klasörüyle birlikte kalıcı olarak silinecek.` : ""
    if (!confirm(`"${company!.name}" bu alandan kaldırılsın mı?${contents} Yol haritası yazısı saklanır.`)) return
    try {
      await sendJson(`/api/patents/companies/${companySlug}?domain=${encodeURIComponent(domainSlug)}`, "DELETE")
      toast.success("Şirket bu alandan kaldırıldı")
      // Only mark as stale: this page's own record is gone, the next page refetches.
      await Promise.all(["patents", "project"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key], refetchType: "none" })))
      router.replace(`/patents/${domainSlug}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kaldırılamadı")
    }
  }

  const { company, domain, subdomains = [], patents = [] } = data ?? {}
  const subdomainField = (initial: string | null): FormField => ({
    name: "subdomain_id", label: "Alt alan", type: "select", initial, placeholder: "Alt alan yok",
    options: subdomains.map((s) => ({ value: s.id, label: s.name })),
  })
  const patentFields = (p?: PatentRow): FormField[] => [
    { name: "title", label: "Patent başlığı", required: true, initial: p?.title },
    { name: "patent_number", label: "Patent numarası", initial: p?.patent_number, placeholder: "US1234567B2" },
    subdomainField(p ? p.subdomain_id : group && group !== UNGROUPED ? group : null),
    { name: "abstract", label: "Özet", type: "textarea", rows: 4, initial: p?.abstract },
    { name: "inventors", label: "Buluşçular", initial: p?.inventors },
    { name: "filing_date", label: "Başvuru tarihi", type: "date", initial: p?.filing_date },
    { name: "publication_date", label: "Yayın tarihi", type: "date", initial: p?.publication_date },
    {
      name: "external_url", label: "Harici bağlantı", type: "url", initial: p?.external_url, placeholder: "https://patents.google.com/patent/…",
      hint: "Boş bırakılırsa patent numarasından Google Patents bağlantısı oluşturulur.",
    },
  ]

  const needle = q.trim().toLocaleLowerCase("tr")
  const visible = patents.filter((p) => !needle ||
    [p.title, p.patent_number, p.abstract, p.inventors].some((v) => v?.toLocaleLowerCase("tr").includes(needle)))
  const groups = [
    ...subdomains.map((s) => ({ id: s.id, name: s.name, owner: s.created_by })),
    ...(patents.some((p) => !p.subdomain_id) ? [{ id: UNGROUPED, name: "Alt alanı belirtilmemiş", owner: null }] : []),
  ].map((g) => ({
    ...g,
    total: patents.filter((p) => (p.subdomain_id ?? UNGROUPED) === g.id).length,
    patents: visible.filter((p) => (p.subdomain_id ?? UNGROUPED) === g.id),
  }))
  const shownGroups = groups.filter((g) => (!group || g.id === group) && (!needle || g.patents.length > 0))
  const isLong = (company?.roadmap_content?.length ?? 0) > LONG_ROADMAP

  const save = async (d: OpenDialog, values: Record<string, string>, file: File | null) => {
    const companyUrl = `/api/patents/companies/${companySlug}`
    if (d.type === "company" || d.type === "roadmap") await sendJson(companyUrl, "PATCH", values)
    else if (d.type === "subdomain") {
      await sendJson("/api/patents/subdomains", "POST", { ...values, company_id: company!.id, domain_id: domain!.id })
    } else if (d.type === "rename") await sendJson(`/api/patents/subdomains/${d.id}`, "PATCH", values)
    else if (d.type === "add") {
      const form = new FormData()
      for (const [key, value] of Object.entries({ ...values, company_id: company!.id, domain_id: domain!.id })) form.append(key, value)
      if (file) form.append("file", file)
      const res = await fetch("/api/patents", { method: "POST", body: form })
      if (!res.ok) throw new Error(await errorMessage(res))
    } else await sendJson(`/api/patents/${d.patent.id}`, "PATCH", values)
    toast.success("Kaydedildi")
    await refresh()
  }

  const dialogProps = (d: OpenDialog): { title: string; fields: FormField[]; description?: string } => {
    switch (d.type) {
      case "company": return { title: "Şirketi Düzenle", fields: [
        { name: "summary", label: "Kısa açıklama", type: "textarea", initial: company?.summary },
        { name: "logo_url", label: "Logo bağlantısı", type: "url", initial: company?.logo_url, placeholder: "https://…", hint: "Boşaltıp kaydederseniz logo Wikipedia'dan otomatik bulunur." },
      ] }
      case "roadmap": return { title: "Yol Haritası Makalesi", description: d.draft
        ? "Yapay zekânın patentlerden hazırladığı taslak. Kontrol edip düzenleyin; Kaydet'e basana kadar yayımlanmaz."
        : "Markdown ve $LaTeX$ desteklenir.", fields: [
        { name: "roadmap_content", label: "Metin", type: "textarea", rows: 16, initial: d.draft ?? company?.roadmap_content },
      ] }
      case "subdomain": return { title: "Yeni Alt Alan", fields: [{ name: "name", label: "Alt alan adı", required: true, placeholder: "Örn: Lidar" }] }
      case "rename": return { title: "Alt Alanı Yeniden Adlandır", fields: [{ name: "name", label: "Alt alan adı", required: true, initial: d.name }] }
      case "add": return { title: "Yeni Patent", fields: [...patentFields(), {
        name: "file", label: "PDF (isteğe bağlı)", type: "pdf", hint: "Drive'da Patentler / Alan / Şirket klasörüne yüklenir.",
      }] }
      case "edit": return { title: "Patenti Düzenle", fields: patentFields(d.patent) }
      case "move": return { title: "Patenti Taşı", description: d.patent.title, fields: [subdomainField(d.patent.subdomain_id)] }
    }
  }

  return (
    <PageShell
      title={company?.name ?? "Şirket"} subtitle={company?.summary}
      back={{ href: `/patents/${domainSlug}`, label: domain?.name ?? "Şirketler" }}
      isLoading={isLoading} error={error}
      action={company && (
        <div className="flex items-center gap-2">
          <CompanyLogo url={company.logo_url} name={company.name} />
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDialog({ type: "company" })}>
            <Pencil className="h-3.5 w-3.5" />
            Düzenle
          </Button>
          {canManage(company.created_by) && (
            <Tooltip content="Bu alandan kaldır">
              <Button
                size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive"
                aria-label="Şirketi bu alandan kaldır" onClick={removeCompany}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </Tooltip>
          )}
        </div>
      )}
    >
      {/* Roadmap */}
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Teknoloji Yol Haritası</h2>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setDialog({ type: "roadmap" })}>
            <Pencil className="h-3.5 w-3.5" />
            {company?.roadmap_content ? "Düzenle" : "Yaz"}
          </Button>
        </div>
        {company?.roadmap_content ? (
          <>
            <div className={cn(isLong && !expanded && "relative max-h-64 overflow-hidden")}>
              <RichText text={company.roadmap_content} />
              {isLong && !expanded && <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card" />}
            </div>
            {isLong && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setExpanded((v) => !v)}>
                {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {expanded ? "Daralt" : "Devamını oku"}
              </Button>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Bu yazı otomatik gelmez, ekipten biri yazar: şirket hangi teknolojilere yöneliyor, patentleri neyi gösteriyor?
              {patents.length > 0
                ? " Sıfırdan başlamak istemezseniz yapay zekâ, buradaki patentlerden bir taslak hazırlayabilir."
                : " Önce patent eklerseniz yapay zekâ bunlardan bir taslak da hazırlayabilir."}
            </p>
            {patents.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={draftRoadmap} disabled={drafting}>
                  {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {drafting ? "Taslak hazırlanıyor…" : "Yapay zekâ ile taslak hazırla"}
                </Button>
                <AiPicker quiet />
              </div>
            )}
          </div>
        )}
        {drafts && drafts.items.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t pt-3 text-xs text-muted-foreground">
            Kayıtlı taslaklarınız:
            {drafts.items.slice(0, 5).map((draft) => (
              <Button key={draft.id} variant="outline" size="sm" className="h-7 text-xs" onClick={() => openDraft(draft.chat_id)}>
                {aiDate.format(new Date(draft.created_at))} · {draft.provider}
              </Button>
            ))}
          </div>
        )}
      </section>

      {/* Patents by sub-domain */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Patentler ({patents.length})</h2>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setDialog({ type: "subdomain" })}>
              <Plus className="h-4 w-4" />Alt Alan
            </Button>
            <Button size="sm" onClick={() => setDialog({ type: "add" })}><Plus className="h-4 w-4" />Patent</Button>
          </div>
        </div>
        {groups.length > 0 && (
          <div className="space-y-2">
            <Input
              aria-label="Patentlerde ara" placeholder="Başlık, numara, özet veya buluşçu ara…" className="max-w-md"
              value={q} onChange={(e) => setQ(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {[{ id: "", name: "Tümü", total: patents.length }, ...groups].map((g) => (
                <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
                  <Badge variant={group === g.id ? "default" : "outline"} className="cursor-pointer text-xs hover:opacity-80 transition-opacity">
                    {g.name} ({g.total})
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        )}
        {shownGroups.length === 0 && (
          <EmptyState>{needle ? "Aramayla eşleşen patent yok." : "Henüz patent yok. Bir alt alan veya patent ekleyin."}</EmptyState>
        )}
        {shownGroups.map((g) => (
          <div key={g.id} className="rounded-xl border divide-y">
            <div className="flex items-center justify-between gap-2 px-4 py-2 bg-muted/50 rounded-t-xl">
              <h3 className="text-sm font-medium">{g.name}</h3>
              {g.id !== UNGROUPED && (
                <div className="flex">
                  <Tooltip content="Yeniden adlandır">
                    <Button
                      variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" aria-label="Alt alanı yeniden adlandır"
                      onClick={() => setDialog({ type: "rename", id: g.id, name: g.name })}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </Tooltip>
                  {g.total === 0 && canManage(g.owner) && (
                    <Tooltip content="Boş alt alanı sil">
                      <Button
                        variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label="Alt alanı sil"
                        onClick={() => remove(`/api/patents/subdomains/${g.id}`, `"${g.name}" alt alanı silinsin mi?`)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </Tooltip>
                  )}
                </div>
              )}
            </div>
            {g.patents.length === 0 && <p className="px-4 py-3 text-xs text-muted-foreground">Bu alt alanda patent yok</p>}
            {g.patents.map((p) => (
              <div key={p.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-medium leading-snug">{p.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      p.patent_number, p.inventors,
                      p.filing_date && `Başvuru: ${formatDate(p.filing_date)}`,
                      p.publication_date && `Yayın: ${formatDate(p.publication_date)}`,
                    ].filter(Boolean).join(" · ")}
                  </p>
                  {p.abstract && <p className="text-sm text-muted-foreground line-clamp-3">{p.abstract}</p>}
                </div>
                <div className="flex flex-wrap justify-end shrink-0 max-w-20 sm:max-w-none">
                  {p.external_url && (
                    <Tooltip content="Kaynağı aç">
                      <Button asChild variant="ghost" size="icon" className="h-7 w-7">
                        <a href={p.external_url} target="_blank" rel="noopener noreferrer" aria-label="Kaynağı aç"><ExternalLink className="h-3.5 w-3.5" /></a>
                      </Button>
                    </Tooltip>
                  )}
                  {p.drive_web_link && (
                    <Tooltip content="PDF'i Drive'da aç">
                      <Button asChild variant="ghost" size="icon" className="h-7 w-7">
                        <a href={p.drive_web_link} target="_blank" rel="noopener noreferrer" aria-label="PDF'i Drive'da aç"><FileText className="h-3.5 w-3.5" /></a>
                      </Button>
                    </Tooltip>
                  )}
                  {subdomains.length > 0 && (
                    <Tooltip content="Başka alt alana taşı">
                      <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Taşı" onClick={() => setDialog({ type: "move", patent: p })}>
                        <FolderInput className="h-3.5 w-3.5" />
                      </Button>
                    </Tooltip>
                  )}
                  {canManage(p.added_by) && (
                    <>
                      <Tooltip content="Düzenle">
                        <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Düzenle" onClick={() => setDialog({ type: "edit", patent: p })}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </Tooltip>
                      <Tooltip content="Sil">
                        <Button
                          variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label="Sil"
                          onClick={() => remove(`/api/patents/${p.id}`, `"${p.title}" patenti${p.drive_file_id ? " ve Drive'daki PDF'i" : ""} silinsin mi?`)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </Tooltip>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}
      </section>

      {dialog && (
        <FormDialog {...dialogProps(dialog)} onClose={() => setDialog(null)} onSubmit={(values, file) => save(dialog, values, file)} />
      )}
    </PageShell>
  )
}
