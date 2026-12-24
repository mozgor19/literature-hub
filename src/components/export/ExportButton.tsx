"use client"

import { useState } from "react"
import { signIn, useSession } from "next-auth/react"
import { useQuery } from "@tanstack/react-query"
import { Download, ExternalLink, FileDown, Loader2, NotebookText } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { fetchJson, sendJson } from "@/lib/fetch-json"

interface Props { kind: "projects" | "spaces"; id: string; name: string }

const NOTEBOOK_URL = "https://notebooklm.google.com"
const SCOPE = "openid email profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/notebook"
const RATE_WAIT_MS = 62_000

/** Take the articles and notes of a project or group out of the app: as a ZIP or into NotebookLM. */
export function ExportButton(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FileDown className="h-4 w-4" />
        Dışa aktar
      </Button>
      {open && <ExportDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function ExportDialog({ kind, id, name, onClose }: Props & { onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const { data: notebook } = useQuery<{ enabled: boolean; allowed: boolean }>({
    queryKey: ["notebooklm"], queryFn: () => fetchJson("/api/notebooklm"),
  })
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Dışa aktar</DialogTitle>
          <DialogDescription>“{name}” içindeki görebildiğiniz makaleler, kaynakça ve notlar.</DialogDescription>
        </DialogHeader>

        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-sm font-medium"><Download className="h-4 w-4 text-primary" />Bilgisayarıma indir</h3>
          <p className="text-sm text-muted-foreground">PDF&apos;ler, BibTeX kaynakçası ve notlar tek bir ZIP dosyasında.</p>
          <Button asChild size="sm"><a href={`/api/${kind}/${id}/export`} download>ZIP indir</a></Button>
        </section>

        <section className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-sm font-medium"><NotebookText className="h-4 w-4 text-primary" />NotebookLM&apos;de aç</h3>
          {notebook?.enabled
            ? <SendToNotebook kind={kind} id={id} allowed={notebook.allowed} onBusy={setBusy} />
            : <ManualSteps />}
        </section>
      </DialogContent>
    </Dialog>
  )
}

function ManualSteps() {
  return (
    <>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Yukarıdan ZIP dosyasını indirip açın.</li>
        <li>NotebookLM&apos;i açıp yeni bir defter oluşturun.</li>
        <li><span className="font-medium text-foreground">PDF</span> klasöründeki dosyaları ve <span className="font-medium text-foreground">notlar.md</span> dosyasını pencereye sürükleyin.</li>
      </ol>
      <NotebookLink />
    </>
  )
}

function NotebookLink() {
  return (
    <Button asChild size="sm" variant="outline">
      <a href={NOTEBOOK_URL} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3.5 w-3.5" />NotebookLM&apos;i aç</a>
    </Button>
  )
}

function SendToNotebook({ kind, id, allowed, onBusy }: { kind: string; id: string; allowed: boolean; onBusy: (busy: boolean) => void }) {
  const { data: session } = useSession()
  const [status, setStatus] = useState<string | null>(null)
  const [result, setResult] = useState<{ added: number; failed: string[]; leftOut: number } | null>(null)

  const addSource = async (notebook: string, article: { id: string; title: string }) => {
    const send = () => fetch("/api/notebooklm/sources", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notebook, article_id: article.id }),
    })
    let res = await send()
    if (res.status === 429) {
      setStatus("NotebookLM dakikada 20 dosya alıyor, bir dakika bekleniyor…")
      await new Promise((resolve) => setTimeout(resolve, RATE_WAIT_MS))
      res = await send()
    }
    return res.ok
  }

  const start = async () => {
    onBusy(true)
    setStatus("Defter oluşturuluyor…")
    try {
      const { notebook, articles, left_out } = await sendJson<{
        notebook: string; articles: Array<{ id: string; title: string }>; left_out: number
      }>("/api/notebooklm", "POST", { kind, id })
      const failed: string[] = []
      for (const [index, article] of articles.entries()) {
        setStatus(`${index + 1} / ${articles.length} makale ekleniyor…`)
        if (!await addSource(notebook, article).catch(() => false)) failed.push(article.title)
      }
      setResult({ added: articles.length - failed.length, failed, leftOut: left_out })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Aktarılamadı", { duration: 10_000 })
    } finally {
      setStatus(null)
      onBusy(false)
    }
  }

  if (result) {
    return (
      <div className="space-y-3 text-sm">
        <p>{result.added} makale kendi NotebookLM hesabınızdaki yeni deftere eklendi.</p>
        {result.failed.length > 0 && <p className="text-muted-foreground">Eklenemeyenler: {result.failed.join(", ")}</p>}
        {result.leftOut > 0 && <p className="text-muted-foreground">Bir defter en fazla 50 kaynak alıyor; {result.leftOut} makale dışarıda kaldı.</p>}
        <NotebookLink />
      </div>
    )
  }
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Makaleler ve notlar kendi NotebookLM hesabınızda yeni bir deftere eklenir. Dosyalar Google&apos;a sizin adınıza gönderilir.
      </p>
      {allowed ? (
        <Button size="sm" onClick={start} disabled={status !== null}>
          {status && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {status ?? "NotebookLM'e aktar"}
        </Button>
      ) : (
        <Button
          size="sm"
          onClick={() => signIn("google", { redirectTo: window.location.href }, { scope: SCOPE, login_hint: session?.user?.email ?? "" })}
        >
          NotebookLM izni ver
        </Button>
      )}
    </>
  )
}
