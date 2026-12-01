import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { findHostedPage } from '@/app-host/extension-registry'
import { hostedSlots } from '@/app-host/hosted-slots'
import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../_components/project-tabs.js'

type Props = {
  params: Promise<{ projectId: string; module: string; path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/**
 * Project-scoped counterpart of `/x/<module>`: renders only pages a hosted
 * distribution registered with `scope: 'project'`, inside the project's
 * breadcrumb and tabs, and 404s for everything else.
 */
export async function generateMetadata({
  params,
}: Pick<Props, 'params'>): Promise<Metadata> {
  const { module } = await params
  const page = findHostedPage(hostedSlots.pages, 'project', module)
  return page ? projectMetadata(params, page.title) : {}
}

export default async function HostedProjectModulePage({
  params,
  searchParams,
}: Props) {
  const { projectId, module, path = [] } = await params
  const page = findHostedPage(hostedSlots.pages, 'project', module)
  if (!page) notFound()
  await requireAppAccess(page.requires ?? {})
  const common = await resolveHostedPageProps(searchParams)
  const { default: Component } = await page.load()
  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <Component path={path} projectId={projectId} {...common} />
    </Page>
  )
}
