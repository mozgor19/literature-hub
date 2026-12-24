import { NextResponse } from "next/server"
import { auth } from "@/auth"

const APP_PAGES = /^\/(articles|patents|fields|projects|spaces|activity|admin|profile)(\/|$)/

// Pages and API routes check the session themselves. This only remembers where a
// signed-out visitor was going, so a link sent by a colleague opens after sign-in.
export const proxy = auth((request) => {
  const { pathname, search } = request.nextUrl
  if (request.auth || !APP_PAGES.test(pathname)) return
  const signIn = new URL("/signin", request.nextUrl)
  signIn.searchParams.set("callbackUrl", pathname + search)
  return NextResponse.redirect(signIn)
})

export const config = {
  matcher: ["/((?!api/auth|api/keep-alive$|_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|icon|apple-icon|pwa-icons|opengraph-image|signin).*)"],
}
