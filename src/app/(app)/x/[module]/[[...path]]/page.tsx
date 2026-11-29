import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { findHostedPage } from '@/app-host/extension-registry'
import { hostedSlots } from '@/app-host/hosted-slots'
import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

type Props = {
  params: Promise<{ module: string; path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * The only route under `/x`. It renders pages a hosted distribution
 * registered at build time and 404s for everything else, so Community
 * exposes nothing here. Access uses the same gate as built-in navigation.
 */
export async function generateMetadata({
  params,
}: Pick<Props, 'params'>): Promise<Metadata> {
  const { module } = await params
  const page = findHostedPage(hostedSlots.pages, 'organization', module)
  return page ? { title: page.title } : {}
}

export default async function HostedModulePage({
  params,
  searchParams,
}: Props) {
  const { module, path = [] } = await params
  const page = findHostedPage(hostedSlots.pages, 'organization', module)
  if (!page) notFound()
  await requireAppAccess(page.requires ?? {})
  const common = await resolveHostedPageProps(searchParams)
  const { default: Component } = await page.load()
  return <Component path={path} {...common} />
}
