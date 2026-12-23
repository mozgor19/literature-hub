export { auth as proxy } from "@/auth"

export const config = {
  matcher: ["/((?!api/auth|api/keep-alive$|_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icon|apple-icon|pwa-icons|opengraph-image|signin).*)"],
}
