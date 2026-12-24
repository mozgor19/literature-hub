import { SpaceDetail } from "@/components/spaces/SpaceDetail"

export const metadata = { title: "Grup – Literature Hub" }

export default async function SpacePage({ params }: { params: Promise<{ id: string }> }) {
  return <SpaceDetail id={(await params).id} />
}
