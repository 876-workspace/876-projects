import Link from 'next/link'
import { createElement, Suspense } from 'react'
import { completedScopeSchema } from '@876/projects/contracts'

import { DashboardData } from '@/features/insights/dashboard-data'
import { loadHomeDashboard } from '@/features/insights/load'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { LiveAgentsProvider } from '@/features/home/live-agents'
import { HomeReload } from '@/features/home/use-home-reload'
import {
  createHomeReads,
  HomeLiveSeed,
  homeSlots,
} from '@/features/layouts/home-tiles'
import { LayoutGrid } from '@/features/layouts/layout-grid'
import { loadLayout } from '@/features/layouts/load-layout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { Card, CardContent } from '@/design-system/data/card'
import { AdjustmentsHorizontalIcon } from '@/components/ui/icons'

const CUSTOMIZE_ICON = createElement(AdjustmentsHorizontalIcon, {
  'aria-hidden': true,
})

export async function HomeData({
  canViewDelivery,
  agentsEnabled,
  permissions,
  modules,
  searchParams,
}: {
  canViewDelivery: boolean
  agentsEnabled: boolean
  permissions: readonly string[]
  modules: readonly string[]
  searchParams: Promise<{
    completed?: string | string[]
    customize?: string | string[]
  }>
}) {
  const { orgId, userId } = await requireProjectsContext()
  const { completed, customize } = await searchParams
  const selected = completedScopeSchema.safeParse(completed)
  const completedScope = selected.success ? selected.data : undefined
  const reads = createHomeReads({
    orgId,
    userId,
    permissions,
    completedScope,
    canViewDelivery: canViewDelivery && agentsEnabled,
  })
  const [chosen, { layout, error }] = await Promise.all([
    // A chosen dashboard replaces the layout; none, or a failed read, keeps it.
    loadHomeDashboard(orgId, userId),
    loadLayout({ orgId, userId, surface: 'home', permissions, modules }),
  ])

  if (chosen) {
    const widgets = layout.tiles.filter((tile) => tile.widget)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-heading text-fg font-medium">{chosen.name}</h2>
          <Link
            href={`/dashboards/${encodeURIComponent(chosen.id)}`}
            className="text-small inline-flex min-h-11 items-center underline"
          >
            Edit dashboard
          </Link>
        </div>
        <DashboardData orgId={orgId} userId={userId} dashboard={chosen} />
        {widgets.length ? (
          <LayoutGrid
            surface="home"
            tiles={widgets}
            slots={homeSlots(widgets, reads)}
            exitHref="/"
          />
        ) : null}
      </div>
    )
  }

  const editing = customize === '1' && !error
  const [scopes, widgetModules] = editing
    ? await Promise.all([
        reads.scopes(),
        layout.available.includes('module-widget')
          ? reads.modules()
          : Promise.resolve(null),
      ])
    : [null, null]

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {error ? (
        <FailureNotice
          label="Your layout could not be loaded"
          error={{ message: error }}
        />
      ) : editing ? null : (
        <div className="flex justify-end">
          <PageHeader.Actions
            actions={[
              {
                id: 'home.customize',
                label: 'Customize',
                icon: CUSTOMIZE_ICON,
                kind: 'link',
                href: '/?customize=1',
                placement: 'overflow',
              },
            ]}
          />
        </div>
      )}
      <HomeReload initialNow={reads.startedAt} />
      <LiveAgentsProvider>
        {canViewDelivery && agentsEnabled ? (
          <Suspense fallback={null}>
            <HomeLiveSeed reads={reads} />
          </Suspense>
        ) : null}
        <LayoutGrid
          surface="home"
          tiles={layout.tiles}
          slots={homeSlots(layout.tiles, reads, completedScope)}
          exitHref="/"
          editor={
            scopes
              ? {
                  scopes,
                  available: layout.available,
                  canSetOrganizationDefault: layout.canSetOrganizationDefault,
                  widgetModules: (widgetModules?.data ?? []).map((module) => ({
                    id: module.id,
                    name: module.pluralName,
                  })),
                }
              : undefined
          }
        />
      </LiveAgentsProvider>
    </div>
  )
}

function SkeletonCard({
  rows,
  className,
}: {
  rows: number
  className?: string
}) {
  return (
    <div className={className}>
      <Card>
        <CardContent>
          <div className="bg-fg/[0.06] h-4 w-32 animate-pulse rounded" />
          <div className="divide-line mt-3 divide-y">
            {Array.from({ length: rows }, (_, index) => (
              <div key={index} className="space-y-2 py-3">
                <div className="bg-fg/[0.06] h-3 w-2/3 animate-pulse rounded" />
                <div className="bg-fg/[0.06] h-3 w-1/3 animate-pulse rounded" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function HomeSkeleton() {
  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12"
      aria-hidden="true"
    >
      <div className="lg:col-span-12">
        <Card className="gap-0 py-0">
          <div className="grid grid-cols-2 gap-2 p-[18px] sm:grid-cols-4">
            {['one', 'two', 'three', 'four'].map((key) => (
              <div key={key} className="flex flex-col items-center gap-2 py-1">
                <div className="bg-fg/[0.06] h-6 w-12 animate-pulse rounded" />
                <div className="bg-fg/[0.06] h-3 w-16 animate-pulse rounded" />
              </div>
            ))}
          </div>
        </Card>
      </div>
      <SkeletonCard rows={3} className="lg:col-span-7" />
      <SkeletonCard rows={3} className="lg:col-span-5" />
      <SkeletonCard rows={2} className="lg:col-span-7" />
      <SkeletonCard rows={2} className="lg:col-span-5" />
    </div>
  )
}
