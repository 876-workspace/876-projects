import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'

export async function LifecycleHealthData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.lifecycleHealth(orgId)
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Lifecycle health is unavailable"
      >
        {result.error.message}
      </Callout>
    )
  const health = result.data
  const rows = [
    [
      'Finalization snapshots failing decode',
      health.finalizationSnapshotDecodeFailures,
    ],
    [
      'Open attempts without a fresh runtime',
      health.nonterminalRunWithoutRuntime,
    ],
    ['Ready to finalize', health.readyToFinalize],
    [
      'Terminal attempts with a running root',
      health.terminalRunWithRunningRoot,
    ],
    [
      'Successful attempts with an unexpectedly open Issue',
      health.successfulRunWithOpenIssue,
    ],
    [
      'Successful attempts with unresolved Tasks',
      health.successfulRunWithUnresolvedTasks,
    ],
    [
      'Successful attempts with unresolved verification',
      health.successfulRunWithUnresolvedVerification,
    ],
    [
      'Completed Issues with active implementation',
      health.completedIssueWithActiveRun,
    ],
    [
      'Terminal attempts with unfinished Steps',
      health.terminalRunWithOpenSteps,
    ],
    [
      'Attempts beyond the interruption policy',
      health.nonterminalRunBeyondInterruptionTtl,
    ],
  ] as const
  return (
    <Card>
      <CardContent>
        <h2 className="mb-3 text-sm font-medium">Lifecycle health</h2>
        <dl className="grid gap-2 text-sm">
          {rows.map(([label, count]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt>{label}</dt>
              <dd className="tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
