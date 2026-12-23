import { Loader2 } from "lucide-react"
import { RichText } from "@/components/ui/rich-text"
import { aiDate, isAnswering, type AiTurn } from "@/components/ai/useAiHistory"

const ACCESS: Record<string, string> = {
  full: "makalenin tam metni okundu",
  partial: "makale çok uzun, metnin baş kısmı okundu",
  pdf: "PDF dosyası okundu",
  none: "yalnızca özet ve notlar kullanıldı",
}

export function Waiting({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      {children}
    </p>
  )
}

/** Questions with their answers, and which AI wrote each. */
export function ChatTurns({ turns }: { turns: AiTurn[] }) {
  return turns.map((turn) => (
    <div key={turn.id} className="space-y-3">
      <p className="whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm">{turn.question}</p>
      <div className="space-y-2 px-3">
        {turn.answer && <RichText text={turn.answer} images={false} />}
        {isAnswering(turn) ? <Waiting>Yanıt hazırlanıyor, sayfadan çıksanız da kaydedilir…</Waiting> : (
          <p className="text-xs text-muted-foreground">
            {turn.status !== "done" && "Yanıt yarıda kesildi · "}
            {[turn.provider, turn.access && ACCESS[turn.access], aiDate.format(new Date(turn.created_at))].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </div>
  ))
}
