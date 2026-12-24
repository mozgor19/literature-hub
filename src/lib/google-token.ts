import { getToken } from "next-auth/jwt"
import { ApiError } from "@/lib/api"

const SIGN_IN_AGAIN = "Google oturumu yenilenmeli: çıkış yapıp yeniden giriş yapın, sonra tekrar deneyin"

/** The user's Google sign-in from their own encrypted session cookie. Never send any of it to the browser. */
export async function googleSignIn(request: Request): Promise<{ refreshToken: string; scope: string }> {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  // The cookie has the __Secure- prefix only over https.
  const secureCookie = (request.headers.get("cookie") ?? "").includes("__Secure-authjs.session-token")
  const token = secret ? await getToken({ req: request, secret, secureCookie }) : null
  if (typeof token?.refreshToken !== "string") throw new ApiError(409, SIGN_IN_AGAIN)
  return { refreshToken: token.refreshToken, scope: token.scope ?? "" }
}

/** A fresh access token for calling Google in the user's name. */
export async function googleAccessToken(refreshToken: string): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token", refresh_token: refreshToken,
    }),
  })
  const { access_token } = await response.json().catch(() => ({})) as { access_token?: string }
  if (!response.ok || !access_token) throw new ApiError(409, SIGN_IN_AGAIN)
  return access_token
}
