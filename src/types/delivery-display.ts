import type { Execution, ExecutionReport } from '@876/projects/contracts'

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
  role: Execution['role']
  reasoningEffort: string | null
}

export type ExecutionTreeNode = {
  execution: Execution
  attempt: number
  children: ExecutionTreeNode[]
  latestReport: ExecutionReportPreview | null
  verification: { passed: number; failed: number; pending: number }
}

export type ExecutionReportPreview = Pick<
  ExecutionReport,
  'id' | 'executionId' | 'sequence' | 'kind' | 'status' | 'result' | 'title'
>
