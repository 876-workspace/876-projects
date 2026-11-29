import type { Execution, Verification } from '@876/projects/contracts'
import type {
  ExecutionTreeNode,
  ExecutionReportPreview,
} from '@/types/delivery-display'

/** Stable order also defines retries; unrelated root executions are never retries. */
export function buildExecutionTree(
  executions: readonly Execution[],
  reports: readonly ExecutionReportPreview[],
  checks: readonly Verification[]
): ExecutionTreeNode[] {
  const ordered = [...executions].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  )
  const nodes = new Map<string, ExecutionTreeNode>()
  const attempts = new Map<string, number>()
  for (const execution of ordered) {
    const attempt = execution.briefId
      ? (attempts.get(execution.briefId) ?? 0) + 1
      : 1
    if (execution.briefId) attempts.set(execution.briefId, attempt)
    nodes.set(execution.id, {
      execution,
      attempt,
      children: [],
      latestReport: null,
      verification: { passed: 0, failed: 0, pending: 0 },
    })
  }
  for (const report of reports) {
    const node = nodes.get(report.executionId)
    if (
      node &&
      (!node.latestReport || report.sequence > node.latestReport.sequence)
    )
      node.latestReport = report
  }
  for (const check of checks) {
    const node = check.executionId ? nodes.get(check.executionId) : undefined
    if (node && check.status !== 'skipped' && check.status !== 'waived') {
      // A check that is running, or could not run on its machine, is still unresolved.
      const key =
        check.status === 'running' || check.status === 'could-not-run'
          ? 'pending'
          : check.status
      node.verification[key]++
    }
  }
  const parents = new Map<string, string | null>()
  for (const node of nodes.values()) {
    const parent = node.execution.parentExecutionId
      ? nodes.get(node.execution.parentExecutionId)
      : undefined
    parents.set(
      node.execution.id,
      parent && parent.execution.runId === node.execution.runId
        ? parent.execution.id
        : null
    )
  }
  // Corrupt historical cycles become inspectable roots, never disappearing work.
  // Each ancestry chain is visited once, including multi-level historical data.
  const resolved = new Set<string>()
  for (const id of nodes.keys()) {
    const path = new Set<string>()
    let current: string | null = id
    while (current && !resolved.has(current)) {
      if (path.has(current)) {
        parents.set(current, null)
        break
      }
      path.add(current)
      current = parents.get(current) ?? null
    }
    for (const visited of path) resolved.add(visited)
  }
  const roots: ExecutionTreeNode[] = []
  for (const node of nodes.values()) {
    const parentId = parents.get(node.execution.id)
    const parent = parentId ? nodes.get(parentId) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}
