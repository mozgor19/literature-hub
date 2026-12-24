// Asks a few questions and writes .env for compose.yaml. Started by kur.sh / kur.bat.
import { createHmac, randomBytes } from "node:crypto"
import { existsSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline/promises"

const FILE = ".env"
const YEAR = 365 * 24 * 60 * 60

/** Supabase-style API key: a token that names a database role. */
export function apiKey(role, secret, now = Math.floor(Date.now() / 1000)) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, iss: "literature-hub", iat: now, exp: now + 20 * YEAR })}`
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`
}

/** "" for this computer, else a bare domain name; null when it is neither. */
export function parseDomain(answer) {
  const domain = answer.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  if (domain === "" || domain === "localhost") return ""
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ? domain : null
}

export const siteUrl = (domain) => domain ? `https://${domain}` : "http://localhost:3000"

export function envFile({ domain, clientId, clientSecret, admin, allowed }) {
  const secret = () => randomBytes(32).toString("hex")
  const jwt = secret()
  const values = {
    NEXTAUTH_URL: siteUrl(domain),
    NEXTAUTH_SECRET: secret(),
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    ADMIN_EMAILS: admin,
    ALLOWED_EMAILS: allowed,
    DB_PASSWORD: secret(),
    SUPABASE_JWT_SECRET: jwt,
    SUPABASE_SERVICE_ROLE_KEY: apiKey("service_role", jwt),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: apiKey("anon", jwt),
    ...(domain && { SITE_ADDRESS: domain, COMPOSE_PATH_SEPARATOR: ":", COMPOSE_FILE: "compose.yaml:compose.domain.yaml" }),
  }
  const lines = Object.entries(values).map(([name, value]) => `${name}=${value}`)
  return `# Bu dosya gizlidir: kimseyle paylaşmayın, kaybetmeyin. Silinirse veritabanına erişilemez.\n${lines.join("\n")}\n`
}

async function main() {
  if (existsSync(FILE)) return console.log(`${FILE} zaten var, sorular atlandı.`)
  const input = createInterface({ input: process.stdin, output: process.stdout })
  const ask = async (question, check) => {
    for (;;) {
      const answer = (await input.question(`\n${question}\n> `)).trim()
      const problem = check?.(answer)
      if (!problem) return answer
      console.log(`  ${problem}`)
    }
  }
  const email = (value) => /^\S+@\S+\.\S+$/.test(value) ? "" : "Geçerli bir e-posta yazın."

  console.log("\nLiterature Hub kurulumu. Ayrıntılı anlatım: docs/kurulum.md")
  const domain = parseDomain(await ask(
    "1/5  Sitenin alan adı (örnek: kutuphane.example.com).\n     Yalnızca bu bilgisayarda kullanacaksanız boş bırakıp Enter'a basın.",
    (value) => parseDomain(value) === null ? "Geçerli bir alan adı yazın ya da boş bırakın." : ""))
  console.log(`
     Şimdi Google'da bir giriş anahtarı oluşturun: https://console.cloud.google.com/auth/clients
     Türü "Web application" olsun ve şu iki adresi aynen ekleyin:
       Authorized JavaScript origins : ${siteUrl(domain)}
       Authorized redirect URIs      : ${siteUrl(domain)}/api/auth/callback/google
     Aynı projede "Google Drive API" de açık olmalı: https://console.cloud.google.com/apis/library/drive.googleapis.com`)
  const clientId = await ask("2/5  Client ID", (value) => /^\S+\.apps\.googleusercontent\.com$/.test(value) ? "" : "Client ID .apps.googleusercontent.com ile biter.")
  const clientSecret = await ask("3/5  Client secret", (value) => /^\S{10,}$/.test(value) ? "" : "Client secret boş olamaz.")
  const admin = await ask("4/5  Yöneticinin Google e-postası", email)
  const allowed = await ask(
    "5/5  Başka kimler girebilsin? E-postaları virgülle ayırın ya da @kurum.edu.tr gibi bir alan adı yazın.\n     Boş bırakırsanız yalnızca yönetici girer.",
    (value) => /^[^\s,]*@[^\s,]+(\s*,\s*[^\s,]*@[^\s,]+)*$|^$/.test(value) ? "" : "E-postaları virgülle ayırın.")
  input.close()

  // Never empty: that would let every Google account in.
  writeFileSync(FILE, envFile({ domain, clientId, clientSecret, admin, allowed: allowed.replace(/\s/g, "") || admin }), { mode: 0o600 })
  console.log(`\nAyarlar ${FILE} dosyasına yazıldı.`)
}

if (process.argv[1]?.endsWith("setup.mjs")) await main()
