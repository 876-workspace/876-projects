import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { EntityCoverage } from './entity-coverage'
import type { DocsCoverage, SoftwareEntity } from '@876/projects/contracts'

async function loadSoftwareMap(orgId: string, projectId: string) {
  const entities: SoftwareEntity[] = []
  let startingAfter: string | undefined
  do {
    const result = await projects.software.list(orgId, projectId, {
      limit: 100,
      startingAfter,
    })
    if (result.error) return { data: null, error: result.error }
    entities.push(...result.data.data)
    startingAfter = result.data.has_more
      ? result.data.data.at(-1)?.id
      : undefined
  } while (startingAfter)
  return { data: entities, error: null }
}

export async function EntityCoverageData({
  orgId,
  projectId,
  coverage,
}: {
  orgId: string
  projectId: string
  coverage: DocsCoverage
}) {
  const [software, gaps] = await Promise.all([
    loadSoftwareMap(orgId, projectId),
    projects.docs.gaps(orgId, projectId, { limit: 1 }),
  ])
  if (software.error) return <ProjectsNotice title={software.error.message} />
  if (gaps.error) return <ProjectsNotice title={gaps.error.message} />
  return (
    <EntityCoverage
      projectId={projectId}
      entities={software.data}
      entries={coverage.entries}
      unbound={gaps.data.unbound}
    />
  )
}
