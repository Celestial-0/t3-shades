import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { SiteShell } from "@/components/core/site/site-shell"
import { ShadeDetail } from "@/components/core/shade-detail/shade-detail"
import { getCatalog, getShade } from "@/lib/core/catalog/catalog"

type Props = { params: Promise<{ id: string }> }

export const dynamicParams = false

export async function generateStaticParams() {
  return (await getCatalog()).shades.map(({ id }) => ({ id }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const shade = await getShade(id)
  if (!shade) notFound()
  return { title: shade.name, description: shade.description ?? shade.tagline }
}

export default async function Page({ params }: Props) {
  const { id } = await params
  const shade = await getShade(id)
  if (!shade) notFound()
  return (
    <SiteShell>
      <ShadeDetail shade={shade} />
    </SiteShell>
  )
}
