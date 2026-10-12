import type { ProjectsServiceClient } from '@876/projects/service'
import type { ImplementationRun, Result } from '@876/projects/contracts'

type Response<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>
type Delivery = ProjectsServiceClient['delivery']
type AgentArtifacts = Delivery['agentArtifacts']

export type DeliveryRunQuery = {
  reportCursor?: string
  activityCursor?: string
  section?: string
  issueRef?: string
  readPlan?: string
}
export type DeliveryRunDetail = {
  run: ImplementationRun
  plan: Response<Delivery['plans']['getForRun']>
  issue: Response<ProjectsServiceClient['issues']['retrieve']>
  project: Response<ProjectsServiceClient['projects']['retrieve']>
  steps: Response<Delivery['steps']['list']>
  tasks: Response<Delivery['tasks']['list']>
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
} & {
  run: Promise<Result<ImplementationRun>>
  transcripts: Promise<Response<AgentArtifacts['listTranscriptsForRun']>>
  traces: Promise<Response<AgentArtifacts['listTracesForRun']>>
  capturePolicy: Promise<Response<Delivery['policy']['retrieve']> | null>
  trackingContext: Promise<Response<Delivery['runs']['compactContext']> | null>
}
