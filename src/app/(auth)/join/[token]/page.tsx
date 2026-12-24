import Link from "next/link"
import { UsersRound } from "lucide-react"
import { auth } from "@/auth"
import { JoinSpaceButton } from "@/components/spaces/JoinSpaceButton"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api"
import { spaceOfInvite } from "@/lib/spaces"

export const metadata = { title: "Gruba katıl – Literature Hub", robots: { index: false }, referrer: "no-referrer" as const }

/** Where an invitation link leads. Whoever has the link may know the name of the group. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const [session, { token }] = await Promise.all([auth(), params])
  const invite = await spaceOfInvite(token).catch((err) => {
    if (err instanceof ApiError) return { error: err.message }
    throw err
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="w-full max-w-sm space-y-6 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <UsersRound className="h-6 w-6" />
        </div>
        {"error" in invite ? (
          <>
            <p className="text-sm text-muted-foreground">{invite.error}</p>
            <Button asChild variant="outline"><Link href="/">Ana sayfaya git</Link></Button>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Bir çalışma grubuna davet edildiniz</p>
              <h1 className="text-2xl font-bold tracking-tight">{invite.name}</h1>
              {invite.description && <p className="text-sm text-muted-foreground">{invite.description}</p>}
            </div>
            {session ? <JoinSpaceButton token={token} /> : (
              <div className="space-y-3">
                <Button asChild size="lg" className="w-full">
                  <Link href={`/signin?callbackUrl=${encodeURIComponent(`/join/${token}`)}`}>Giriş yapıp katıl</Link>
                </Button>
                <p className="text-xs text-muted-foreground">Google hesabınız yeterli; ayrıca kayıt olmanız gerekmez.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
