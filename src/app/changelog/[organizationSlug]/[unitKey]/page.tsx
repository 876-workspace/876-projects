import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PublicChangelogView } from '@/features/projects/releases/public-changelog-view'
import { fetchPublicChangelog } from '@/lib/public-changelog'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ organizationSlug: string; unitKey: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { organizationSlug, unitKey } = await params
  const changelog = await fetchPublicChangelog(
    decodeURIComponent(organizationSlug),
    decodeURIComponent(unitKey)
  )
  if (!changelog) return {}
  return { title: `${changelog.projectName} changelog` }
}

export default async function PublicChangelogPage({ params }: Props) {
  const { organizationSlug, unitKey } = await params
  const changelog = await fetchPublicChangelog(
    decodeURIComponent(organizationSlug),
    decodeURIComponent(unitKey)
  )
  if (!changelog) notFound()

  return <PublicChangelogView changelog={changelog} />
}
