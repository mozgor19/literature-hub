import NextAuth from "next-auth"
import Google from "next-auth/providers/google"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"
import { renewDriveToken } from "@/lib/drive-token"

async function refreshGoogleAccessToken(token: {
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
}) {
  if (!token.refreshToken) {
    throw new Error("Google refresh token bulunamadı")
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    }),
  })

  const tokens = await response.json() as {
    access_token?: string
    expires_in?: number
    refresh_token?: string
    error?: string
    error_description?: string
  }

  if (!response.ok || !tokens.access_token || !tokens.expires_in) {
    throw new Error(tokens.error_description ?? tokens.error ?? "Google access token yenilenemedi")
  }

  return {
    ...token,
    accessToken: tokens.access_token,
    expiresAt: Math.floor(Date.now() / 1000) + tokens.expires_in,
    refreshToken: tokens.refresh_token ?? token.refreshToken,
    error: undefined,
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          // drive.file = only files the app creates/opens; minimal Drive scope.
          // Required as fallback when GOOGLE_SERVICE_ACCOUNT_JSON is not set.
          // If the service account is configured it handles Drive for everyone
          // and this token is never used for Drive ops.
          scope: "openid email profile https://www.googleapis.com/auth/drive.file",
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  callbacks: {
    signIn({ user }) {
      // Optional allowlist; when unset, sign-in works exactly as before.
      const allowed = (process.env.ALLOWED_EMAILS ?? "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
      if (allowed.length === 0) return true
      const email = (user.email ?? "").toLowerCase()
      if (!email) return false
      return isAdmin(email) || allowed.some((entry) =>
        entry.startsWith("@") ? email.endsWith(entry) : email === entry
      )
    },
    async jwt({ token, account, user }) {
      if (account && user) {
        // First sign-in: persist/refresh Drive tokens and sync user to DB
        token.accessToken = account.access_token
        token.refreshToken = account.refresh_token
        token.expiresAt = account.expires_at
        token.scope = account.scope

        const adminEmails = new Set(
          (process.env.ADMIN_EMAILS ?? "")
            .split(",")
            .map((e) => e.trim().toLowerCase())
            .filter(Boolean)
        )
        const isAdminUser = adminEmails.has((user.email ?? "").toLowerCase())

        // Step 1: upsert core user fields (always works, no migration required)
        const { data: dbUser, error: upsertError } = await supabase
          .from("users")
          .upsert(
            { email: user.email!, name: user.name ?? null, image: user.image ?? null },
            { onConflict: "email" }
          )
          .select("id")
          .single()

        if (upsertError || !dbUser?.id) {
          throw new Error(`DB user upsert failed: ${upsertError?.message ?? "no id returned"}`)
        }

        // Step 2: sync is_admin flag — best-effort, silently skipped if migration
        // 002 hasn't been applied yet (column won't exist until you run it).
        const { error: adminErr } = await supabase
          .from("users")
          .update({ is_admin: isAdminUser })
          .eq("id", dbUser.id)
        if (adminErr) {
          console.warn("is_admin sync skipped (run migration 002 in Supabase):", adminErr.message)
        }

        // Without the Drive box ticked the new token could not reach the files.
        if (account.refresh_token && account.scope?.includes("/auth/drive.file")) await renewDriveToken(dbUser.id, account.refresh_token)

        token.dbUserId = dbUser.id
        token.isAdmin = isAdminUser
        return token
      }

      if (token.expiresAt && token.expiresAt > Math.floor(Date.now() / 1000) + 60) {
        return token
      }

      try {
        return await refreshGoogleAccessToken(token)
      } catch (error) {
        console.error("Google token refresh failed:", error)
        token.error = "RefreshAccessTokenError"
        // Without a back-off every request would wait on Google again.
        token.expiresAt = Math.floor(Date.now() / 1000) + 10 * 60
      }

      return token
    },
    async session({ session, token }) {
      // The Google access token stays in the encrypted cookie: /api/auth/session
      // is readable by any script on the page and no client code needs it.
      session.user.id = token.dbUserId ?? token.sub!
      session.user.isAdmin = token.isAdmin ?? false
      session.error = token.error
      return session
    },
  },
})
