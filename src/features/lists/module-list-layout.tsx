import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { moduleResourceKey } from '@876/projects/views'

import { FailureNotice } from '@/design-system/data/failure-notice'

import { loadListedModule, moduleHref } from './load-module'
import { PlanningListLayout } from './planning-list-layout'

/** The records of one custom module, in the workspace or in one project. */
export async function ModuleListLayout({
  moduleKey,
  projectId,
  children,
}: {
  moduleKey: string
  projectId?: string
  children: ReactNode
}) {
  const loaded = await loadListedModule(moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error')
    return (
      <FailureNotice label="Records could not be loaded" error={loaded.error} />
    )
  const { key, pluralName, fields, statuses } = loaded.module
  return (
    <PlanningListLayout
      resource={moduleResourceKey(key)}
      basePath={moduleHref(key, projectId)}
      scope={projectId ? { project: projectId } : undefined}
      module={{ key, pluralName, fields, statuses }}
    >
      {children}
    </PlanningListLayout>
  )
}
