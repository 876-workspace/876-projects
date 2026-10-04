import type { ProjectsServiceClient } from '@876/projects/service'
import type { ImplementationRun, Result } from '@876/projects/contracts'

type Response<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>
type Delivery = ProjectsServiceClient['delivery']

export type DeliveryRunQuery = {
  reportCursor?: string
  activityCursor?: string
  section?: string
}
export type DeliveryRunDetail = {
  wikiPages: Response<ProjectsServiceClient['wiki']['summaries']>
  repositories: Response<Delivery['repositories']['list']>
  repositoryLinks: Response<Delivery['repositories']['listByProject']>
  run: ImplementationRun
  issue: Response<ProjectsServiceClient['issues']['retrieve']>
  project: Response<ProjectsServiceClient['projects']['retrieve']>
  steps: Response<Delivery['steps']['list']>
  briefs: Response<Delivery['briefs']['list']>
  decisions: Response<Delivery['decisions']['list']>
  executions: Response<Delivery['executions']['list']>
  checks: Response<Delivery['verificationChecks']['list']>
  criteria: Response<Delivery['acceptanceCriteria']['list']>
  reports: Response<Delivery['reports']['listByRun']>
  activity: Response<Delivery['runs']['activity']>
  development: Response<ProjectsServiceClient['developmentLinks']['list']>
}
export type DeliveryRunResult = Result<DeliveryRunDetail>

export type DeliveryRunSources = {
  [Key in Exclude<keyof DeliveryRunDetail, 'run'>]: Promise<
    DeliveryRunDetail[Key]
  >
} & { run: Promise<Result<ImplementationRun>> }
