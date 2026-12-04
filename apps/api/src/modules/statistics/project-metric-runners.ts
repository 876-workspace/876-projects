import { getProjectProgress } from '../projects/index.js'
import {
  countProjects,
  type ProjectPredicate,
} from './statistics.repository.js'
import {
  MetricUnavailableError,
  type CalcInput,
  type CalcResult,
  type MetricRunner,
} from './statistics.types.js'

const projectRunner =
  (predicate: ProjectPredicate): MetricRunner =>
  (input) =>
    countProjects(input, predicate)

async function progressOf(input: CalcInput) {
  if (input.scope.type !== 'project')
    throw new MetricUnavailableError(
      'metrics/invalid-request',
      'This metric needs a project scope.'
    )
  const progress = await getProjectProgress(input.tenantId, input.scope.id)
  if (!progress)
    throw new MetricUnavailableError(
      'metrics/invalid-request',
      'The project does not exist in this organization.'
    )

  return progress
}

const plain = (value: number): CalcResult => ({
  value,
  series: null,
  breakdown: null,
})

export const projectMetricRunners: Record<string, MetricRunner> = {
  'project-scope': async (input) => plain((await progressOf(input)).work.total),
  'project-completion': async (input) => {
    const { countRatio } = (await progressOf(input)).work
    if (countRatio === null)
      throw new MetricUnavailableError(
        'metrics/nothing-to-measure',
        'The project has no Issues yet, so there is no completion to measure.'
      )

    // Basis points: 2834 is 28.34%.
    return plain(Math.round(countRatio * 10_000))
  },
  'projects-active': projectRunner('active'),
  'projects-at-risk': projectRunner('at-risk'),
}
