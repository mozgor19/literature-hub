import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PROVIDERS, type ProviderId } from "@/lib/ai-providers"

/** How to get a key from one provider. */
export function ProviderSteps({ provider }: { provider: ProviderId }) {
  const { label, steps, note, keyUrl } = PROVIDERS[provider]
  return (
    <div className="space-y-3 text-sm">
      <ol className="list-decimal space-y-1 pl-5 marker:text-muted-foreground">
        {steps.map((step) => <li key={step}>{step}</li>)}
      </ol>
      <p className="text-muted-foreground">{note}</p>
      <Button asChild variant="outline" size="sm">
        <a href={keyUrl} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="h-3.5 w-3.5" />
          {label} anahtarı al
        </a>
      </Button>
    </div>
  )
}
