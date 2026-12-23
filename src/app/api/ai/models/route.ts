import { NextResponse } from "next/server"
import { ApiError, route } from "@/lib/api"
import { aiClient } from "@/lib/ai"
import { loadKeys } from "@/lib/ai-keys"
import { isProviderId } from "@/lib/ai-providers"

// GET ?provider= — the models the user's stored key can use.
export const GET = route(async ({ request, userId }) => {
  const provider = new URL(request.url).searchParams.get("provider")
  const stored = await loadKeys(userId)
  const entry = stored && stored !== "unreadable" && isProviderId(provider) ? stored.keys[provider] : undefined
  if (!entry || !isProviderId(provider)) throw new ApiError(404, "Bu sağlayıcı için kayıtlı anahtar yok")
  return NextResponse.json(await aiClient(provider, entry.key).models())
})
