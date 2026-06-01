import { auth } from "@/auth"
import { ActivityLogTable } from "@/components/activity/ActivityLogTable"

export const metadata = { title: "Aktivite Geçmişi – Literature Hub" }

export default async function ActivityPage() {
  const session = await auth()
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Aktivite Geçmişi</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Tüm alan ve makale işlemleri. İsim değiştirme ve makale taşıma işlemleri geri alınabilir.
        </p>
      </div>
      <ActivityLogTable isAdmin={session?.user?.isAdmin ?? false} currentUserId={session?.user?.id ?? ""} />
    </div>
  )
}
