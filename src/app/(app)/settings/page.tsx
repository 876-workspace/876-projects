import Link from 'next/link'

import { resolveAccessContext } from '@/lib/auth/access-context'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { resolveSettingsNav } from './_lib/resolve-settings-nav.js'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const access = await requireAppPermission('settings.view')
  const { orgId } = await requireProjectsContext()
  const result = await resolveAccessContext(access.subject.userId, orgId)
  const groups =
    result.status === 'ok' ? resolveSettingsNav(result.context) : []

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Settings</PageTitle>
        <PageDescription>Workspace configuration for Projects.</PageDescription>
      </PageHeader>
      {groups.map((group) => (
        <Card key={group.label}>
          <CardHeader>
            <CardTitle
              role="heading"
              aria-level={2}
              id={`settings-${group.label}`}
            >
              {group.label}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-line divide-y">
              {group.items.map((item) =>
                item.availability === 'available' && item.href ? (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="focus-visible:outline-info group flex items-center justify-between gap-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <span className="text-fg text-small font-medium group-hover:underline">
                        {item.label}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-fg-muted text-small"
                      >
                        →
                      </span>
                    </Link>
                  </li>
                ) : (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <span className="text-fg-muted text-small">
                      {item.label}
                    </span>
                    <Badge variant="dot" tone="neutral">
                      Planned
                    </Badge>
                  </li>
                )
              )}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
