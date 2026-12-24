import { createHmac } from "node:crypto"
import { readFileSync } from "node:fs"
import { unzipSync } from "fflate"
import { describe, expect, it } from "vitest"
import { zipStream, type ZipEntry } from "@/lib/zip"
import { setupSql } from "../scripts/build-setup-sql.mjs"
import { apiKey, envFile, parseDomain } from "../scripts/setup.mjs"

describe("supabase/setup.sql", () => {
  it("matches the migrations (npm run setup-sql)", () => {
    expect(readFileSync("supabase/setup.sql", "utf8")).toBe(setupSql())
  })
})

describe("setup questions", () => {
  it("reads a domain however it is typed", () => {
    expect(parseDomain("https://Lib.Example.com/x")).toBe("lib.example.com")
    expect(parseDomain("")).toBe("")
    expect(parseDomain("localhost")).toBe("")
    expect(parseDomain("not a domain")).toBeNull()
  })
  it("signs keys the database API accepts", () => {
    const [header, payload, signature] = apiKey("anon", "s").split(".")
    expect(signature).toBe(createHmac("sha256", "s").update(`${header}.${payload}`).digest("base64url"))
    expect(JSON.parse(Buffer.from(payload, "base64url").toString())).toMatchObject({ role: "anon" })
  })
  it("writes fresh secrets and the right address", () => {
    const answers = { clientId: "c", clientSecret: "s", admin: "a@b.c", allowed: "a@b.c" }
    const local = envFile({ ...answers, domain: "" })
    expect(local).toContain("NEXTAUTH_URL=http://localhost:3000\n")
    expect(local).not.toContain("COMPOSE_FILE")
    expect(envFile({ ...answers, domain: "" })).not.toBe(local)
    expect(envFile({ ...answers, domain: "lib.example.com" })).toContain("SITE_ADDRESS=lib.example.com\n")
  })
})

describe("zipStream", () => {
  it("writes a readable archive and asks for one file at a time", async () => {
    const asked: string[] = []
    async function* entries(): AsyncGenerator<ZipEntry> {
      for (const name of ["çalışma.txt", "b.txt"]) {
        asked.push(name)
        yield { name, data: new TextEncoder().encode(name) }
      }
    }
    const reader = zipStream(entries()).getReader()
    const chunks = [(await reader.read()).value!]
    expect(asked).toEqual(["çalışma.txt"])
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      chunks.push(value)
    }
    const files = unzipSync(new Uint8Array(Buffer.concat(chunks)))
    expect(Object.keys(files)).toEqual(["çalışma.txt", "b.txt"])
    expect(new TextDecoder().decode(files["b.txt"])).toBe("b.txt")
  })
})
