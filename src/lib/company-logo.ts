import { titleKey } from "@/lib/similarity"

/** Company logos from Wikidata, the database behind Wikipedia's info boxes. */
const API = "https://www.wikidata.org/w/api.php"

interface Claim {
  rank: "preferred" | "normal" | "deprecated"
  mainsnak: { datavalue?: { value: unknown } }
  qualifiers?: Record<string, unknown>
}
export interface WikidataEntity { claims?: Record<string, Claim[]> }

const LOGO = "P154"
const ENDED = "P582"
/** Headquarters, industry, legal form, stock exchange: only organisations have these. */
const ORGANISATION = ["P159", "P452", "P1454", "P414"]

const MAX_WAIT_S = 5

async function wikidata<T>(params: Record<string, string>, retry = true): Promise<T> {
  const res = await fetch(`${API}?${new URLSearchParams({ ...params, format: "json" })}`, {
    headers: { Accept: "application/json", "User-Agent": "LiteratureHub/1.0" },
    signal: AbortSignal.timeout(5000),
  })
  // A few quick lookups are already "too many"; it then asks for a pause of some seconds.
  const wait = Number(res.headers.get("retry-after"))
  if (res.status === 429 && retry && wait > 0 && wait <= MAX_WAIT_S) {
    await new Promise((resolve) => setTimeout(resolve, wait * 1000))
    return wikidata(params, false)
  }
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}`)
  return await res.json() as T
}

/** "Boeing Co." and "California Institute of Technology (Caltech)" without the additions. */
export function bareName(name: string): string {
  const bare = name.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()
    .replace(/(?:[\s,]+(?:inc|corp|corporation|co|company|ltd|limited|llc|plc|gmbh|ag|sa|a\.?\s?ş|holding)\.?)+$/i, "").trim()
  return bare || name.trim()
}

/** The current logo of an organisation, preferably not a white one: logos are shown on white. */
export function logoFile({ claims = {} }: WikidataEntity): string | null {
  if (!ORGANISATION.some((property) => claims[property]?.length)) return null
  const files = (claims[LOGO] ?? [])
    .filter((claim) => claim.rank !== "deprecated" && !claim.qualifiers?.[ENDED])
    .map((claim) => ({ file: claim.mainsnak.datavalue?.value, preferred: claim.rank === "preferred" }))
    .filter((c): c is { file: string; preferred: boolean } => typeof c.file === "string")
    .sort((a, b) => Number(/white/i.test(a.file)) - Number(/white/i.test(b.file)) || Number(b.preferred) - Number(a.preferred))
  return files[0]?.file ?? null
}

/** Address of the logo of a well-known company; null when there is none or the lookup fails. */
export async function findCompanyLogo(name: string): Promise<string | null> {
  try {
    const wanted = bareName(name)
    const { search = [] } = await wikidata<{ search?: Array<{ id: string; label?: string; match?: { text?: string } }> }>({
      action: "wbsearchentities", search: wanted, language: "en", uselang: "en", type: "item", limit: "7",
    })
    // The search also returns names that only start like this one.
    const ids = search
      .filter((hit) => [hit.label, hit.match?.text].some((text) => text && titleKey(bareName(text)) === titleKey(wanted)))
      .map((hit) => hit.id).slice(0, 4)
    if (ids.length === 0) return null
    const { entities = {} } = await wikidata<{ entities?: Record<string, WikidataEntity> }>({
      action: "wbgetentities", ids: ids.join("|"), props: "claims",
    })
    const file = ids.map((id) => entities[id] && logoFile(entities[id])).find(Boolean)
    return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=250` : null
  } catch (err) {
    console.warn("Logo lookup failed:", String(err))
    return null
  }
}
