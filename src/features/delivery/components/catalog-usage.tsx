import Link from 'next/link'
import type { AiCatalogUsageKind } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function CatalogUsageData({
  orgId,
  kind,
  entryKey,
}: {
  orgId: string
  kind: AiCatalogUsageKind
  entryKey: string
}) {
  const result = await projects.delivery.catalog.usage(orgId, kind, entryKey)
  if (result.error)
    return (
      <ProjectsNotice
        title="Recent usage unavailable"
        description={result.error.message}
      />
    )
  const usage = result.data
  return (
    <section
      className="flex flex-col gap-2 text-xs"
      aria-label="Recent execution usage"
    >
      <h3 className="text-sm font-medium">Recent execution usage</h3>
      <p>
        {usage.executions} executions in your organization in the past 30 days.
      </p>
      {kind === 'harness' ? (
        <ul>
          {usage.harnessVersions.map((row) => (
            <li key={row.version ?? 'unknown'}>
              Version {row.version ?? 'not reported'}: {row.executions}
            </li>
          ))}
        </ul>
      ) : null}
      <ul>
        {usage.routes.map((row) => (
          <li key={row.routeKey ?? 'unknown'}>
            {row.routeKey ? (
              <Link
                href={`/delivery/ai-catalog/routes/${encodeURIComponent(row.routeKey)}`}
              >
                {row.routeKey}
              </Link>
            ) : (
              'Route not reported'
            )}
            : {row.executions}
          </li>
        ))}
      </ul>
      <ul>
        {usage.controllers.map((row) => (
          <li key={row.harnessKey ?? 'unknown'}>
            Controller{' '}
            {row.harnessKey ? (
              <Link
                href={`/delivery/ai-catalog/harnesses/${encodeURIComponent(row.harnessKey)}`}
              >
                {row.harnessKey}
              </Link>
            ) : (
              'not reported'
            )}
            : {row.executions}
          </li>
        ))}
      </ul>
    </section>
  )
}
