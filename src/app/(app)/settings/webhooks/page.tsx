import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookEndpoint } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

import { ProjectsWebhookEndpointList } from './_components/webhook-endpoint-list.js'

export const metadata = { title: 'Webhooks' }

export default async function WebhooksPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  await requireProjectsContext()
  const result = await integration.listWebhookEndpoints()

  const endpoints = (result.data?.data ?? []).map(toUiWebhookEndpoint)

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Webhooks</PageTitle>
          <p className="sr-only">Signed https endpoints that receive project events. Rotate a secret when it may have leaked — the new value is shown once.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('settings.webhooks', "/settings/webhooks/new", "New endpoint")]} />
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Webhook endpoints could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Webhook endpoints
            </CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ProjectsWebhookEndpointList endpoints={endpoints} />
          </CardContent>
          <CardFooter className="text-fg-muted text-caption">
            {`${endpoints.length} endpoints in this view`}
          </CardFooter>
        </Card>
        {endpoints.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {endpoints.map((endpoint) => (
              <li key={endpoint.id}>
                <Link
                  href={`/settings/webhooks/${encodeURIComponent(endpoint.id)}`}
                  className="focus-visible:outline-info text-caption rounded-sm font-medium break-all underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {endpoint.url}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
