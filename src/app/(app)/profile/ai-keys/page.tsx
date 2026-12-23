import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { ProviderSteps } from "@/components/profile/ProviderSteps"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PROVIDER_IDS, PROVIDERS } from "@/lib/ai-providers"

export const metadata = { title: "Yapay Zekâ Anahtarı Nasıl Alınır? – Literature Hub" }

export default function AiKeysGuide() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ml-3 text-muted-foreground">
          <Link href="/profile"><ArrowLeft className="h-4 w-4" />Profilim</Link>
        </Button>
        <h1 className="text-2xl font-bold">Yapay zekâ anahtarı nasıl alınır?</h1>
        <p className="text-sm text-muted-foreground">
          Makale ve proje sohbeti, etiket önerisi ve yol haritası taslağı kendi anahtarınızla çalışır.
          Birini seçmeniz yeterli; ücretsiz denemek için en kolayı Gemini. Birden fazla anahtar ekleyip istediğiniz zaman
          aralarında geçiş yapabilirsiniz.
        </p>
      </div>
      {PROVIDER_IDS.map((id) => (
        <section key={id} id={id} className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-4">
          <h2 className="flex items-center gap-2 font-semibold">
            {PROVIDERS[id].label}
            <Badge variant={PROVIDERS[id].free ? "default" : "secondary"}>{PROVIDERS[id].price}</Badge>
          </h2>
          <ProviderSteps provider={id} />
        </section>
      ))}
      <p className="text-sm text-muted-foreground">
        Anahtarınız şifrelenerek saklanır, ekranda bir daha gösterilmez ve yalnızca seçtiğiniz servise gönderilir.
        Anahtarı kimseyle paylaşmayın; paylaşıldığını düşünüyorsanız servisin sayfasından silip yenisini oluşturun.
      </p>
    </div>
  )
}
