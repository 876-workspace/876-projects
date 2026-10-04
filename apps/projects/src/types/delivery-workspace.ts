import type {
  AgentExecution,
  AgentExecutionReportSummary,
  ImplementationBrief,
  VerificationCheck,
} from '@876/projects/contracts'

export type DeliveryBriefLane = {
  brief: ImplementationBrief
  authorExecution: AgentExecution | null
  executions: {
    execution: AgentExecution
    reports: AgentExecutionReportSummary[]
    latestReport: AgentExecutionReportSummary | null
    checks: VerificationCheck[]
  }[]
  checks: VerificationCheck[]
}
