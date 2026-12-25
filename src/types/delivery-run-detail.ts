import type { ProjectsServiceClient } from '@876/projects/service'
import type { Run, Result } from '@876/projects/contracts'

type Response<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>
type Delivery = ProjectsServiceClient['delivery']
type AgentArtifacts = Delivery['agentArtifacts']

export type DeliveryRunQuery = {
  reportCursor?: string
  activityCursor?: string
  /** History filter: all, comments, changes or agents. */
  activity?: string
  actor?: string
  section?: string
  issueRef?: string
  readPlan?: string
  runtimeExecution?: string
}
export type DeliveryRunDetail = {
  run: Run
  plan: Response<Delivery['plans']['getForRun']>
  issue: Response<ProjectsServiceClient['issues']['retrieve']>
  project: Response<ProjectsServiceClient['projects']['retrieve']>
  steps: Response<Delivery['steps']['list']>
  tasks: Response<Delivery['tasks']['list']>
  briefs: Response<Delivery['briefs']['list']>
  decisions: Response<Delivery['decisions']['list']>
  executions: Response<Delivery['executions']['list']>
  checks: Response<Delivery['verifications']['list']>
  criteria: Response<Delivery['acceptanceCriteria']['list']>
  reports: Response<Delivery['reports']['listByRun']>
  activity: Response<Delivery['runs']['activity']>
  development: Response<ProjectsServiceClient['developmentLinks']['list']>
  taskRollups?: Response<ProjectsServiceClient['runtime']['taskRollups']>
  usageSummary?: Response<Delivery['usage']['summary']>
}
export type DeliveryRunResult = Result<DeliveryRunDetail>

export type DeliveryRunSources = {
  [Key in Exclude<
    keyof DeliveryRunDetail,
    'run' | 'taskRollups' | 'usageSummary'
  >]: Promise<DeliveryRunDetail[Key]>
} & {
  run: Promise<Result<Run>>
  taskRollups: Promise<
    Response<ProjectsServiceClient['runtime']['taskRollups']>
  >
  usageSummary: Promise<Response<Delivery['usage']['summary']>>
  transcripts: Promise<Response<AgentArtifacts['listTranscriptsForRun']>>
  traces: Promise<Response<AgentArtifacts['listTracesForRun']>>
  capturePolicy: Promise<Response<Delivery['policy']['retrieve']> | null>
  trackingContext: Promise<Response<Delivery['runs']['compactContext']> | null>
}
