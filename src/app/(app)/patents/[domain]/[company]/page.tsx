import { PatentCompany } from "@/components/patents/PatentCompany"

export const metadata = { title: "Şirket Patentleri – Literature Hub" }

export default async function PatentCompanyPage({ params }: { params: Promise<{ domain: string; company: string }> }) {
  const { domain, company } = await params
  return <PatentCompany domainSlug={decodeURIComponent(domain)} companySlug={decodeURIComponent(company)} />
}
