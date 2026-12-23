import { PatentCompanies } from "@/components/patents/PatentCompanies"

export const metadata = { title: "Patent Alanı – Literature Hub" }

export default async function PatentDomainPage({ params }: { params: Promise<{ domain: string }> }) {
  const { domain } = await params
  return <PatentCompanies domainSlug={decodeURIComponent(domain)} />
}
