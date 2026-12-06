import type { Metadata } from 'next'

import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import { Page } from '@/design-system/layout/page'
import CustomersOrgPage from '@/features/customers/pages/customers-org-page'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Customers' }

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireAppAccess({ module: 'customers', permission: 'projects.view' })
  const [{ path = [] }, props] = await Promise.all([
    params,
    resolveHostedPageProps(searchParams),
  ])
  return (
    <Page>
      <CustomersOrgPage {...props} path={path} />
    </Page>
  )
}
