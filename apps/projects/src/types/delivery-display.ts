import type {
  AgentExecution,
  AgentExecutionReport,
} from '@876/projects/contracts'

export type ExecutionAttributionDisplay = {
  model: {
    key: string | null
    name: string
    iconKey?: string
    providerKey: string | null
  }
  harness: { key: string | null; name: string; iconKey?: string }
  route: {
    key: string | null
    name: string | null
    gatewayProviderKey: string | null
  }
  role: AgentExecution['role']
  reasoningEffort: string | null
}

export type ExecutionTreeNode = {
  execution: AgentExecution
  attempt: number
  children: ExecutionTreeNode[]
  latestReport: ExecutionReportPreview | null
  verification: { passed: number; failed: number; pending: number }
}

export type ExecutionReportPreview = Pick<
  AgentExecutionReport,
  'id' | 'executionId' | 'sequence' | 'kind' | 'status' | 'outcome' | 'title'
>
