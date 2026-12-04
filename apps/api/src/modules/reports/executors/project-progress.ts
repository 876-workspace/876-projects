import { getProjectProgressMany } from '../../projects/index.js'
import { listScopedProjects } from '../../statistics/datasets/projects.js'
import { done, percent, type ReportExecutor } from './types.js'

export const projectProgressExecutor: ReportExecutor = async (context) => {
  const projects = await listScopedProjects(context)
  // The calculation behind the project-scope and project-completion metrics.
  const progress = await getProjectProgressMany(
    context.tenantId,
    projects.map((project) => project.id)
  )
  const rows = projects.map((project) => {
    const work = progress.get(project.id)?.work
    return {
      project: project.id,
      'project-name': project.name,
      status: project.status,
      health: project.health,
      scope: work?.total ?? null,
      completed: work?.completed ?? null,
      started: work?.started ?? null,
      'not-started': work?.notStarted ?? null,
      canceled: work?.canceled ?? null,
      'completion-percent': percent(work?.countRatio ?? null),
    }
  })
  return done({
    rows,
    totals: (filtered) => {
      const total = (key: string) =>
        filtered.reduce((sum, row) => sum + Number(row[key] ?? 0), 0)
      const scope = total('scope')
      return {
        'completion-percent': percent(
          scope > 0 ? total('completed') / scope : null
        ),
      }
    },
  })
}
