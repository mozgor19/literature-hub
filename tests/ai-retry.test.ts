import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { askText } from "@/lib/ai"
import { compatibleClient } from "@/lib/ai-compatible"

const question = { system: "s", messages: [{ role: "user" as const, content: "q" }], effort: "low" as const }
const answer = () => new Response('data: {"choices":[{"delta":{"content":"tamam"}}]}\n\ndata: [DONE]\n\n')
const error = (status: number) => new Response(JSON.stringify([{ error: { code: status, message: "x" } }]), { status })

/** Answers with each response in turn; returns the request bodies. */
function provider(...responses: Array<() => Response>) {
  const bodies: Array<{ model: string; reasoning_effort?: string }> = []
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string))
    return responses[bodies.length - 1]()
  })
  return bodies
}

describe("an overloaded AI provider", () => {
  beforeEach(() => {
    vi.stubGlobal("setTimeout", (run: () => void) => { run(); return 0 })
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it("is asked again, the last time without optional settings", async () => {
    const bodies = provider(() => error(503), () => error(500), answer)
    const client = compatibleClient("gemini", "k", "gemini-helium")
    expect(await askText(client, question)).toBe("tamam")
    expect(bodies.map((b) => b.reasoning_effort)).toEqual(["low", "low", undefined])
    expect(client.label).toBe("Gemini")
  })
  it("is replaced by the stable model, and that is said", async () => {
    const bodies = provider(() => error(503), () => error(503), () => error(503), answer)
    const client = compatibleClient("gemini", "k", "gemini-helium")
    expect(await askText(client, question)).toBe("tamam")
    expect(bodies.at(-1)?.model).toBe("gemini-3.8-flash")
    expect(client.label).toBe("Gemini (gemini-3.8-flash)")
  })
  it("gives up with the original reason", async () => {
    provider(() => error(503), () => error(503), () => error(503), () => error(429))
    await expect(askText(compatibleClient("gemini", "k", "gemini-helium"), question)).rejects.toThrow("hata 503")
  })
  it("doesn't repeat what can't succeed", async () => {
    const bodies = provider(() => error(429))
    await expect(askText(compatibleClient("gemini", "k", "gemini-helium"), question)).rejects.toThrow("sınırına")
    expect(bodies).toHaveLength(1)
  })
})
