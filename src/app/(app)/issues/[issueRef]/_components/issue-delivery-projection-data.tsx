import type {
  DeliveryState,
  IssueDeliveryProjection,
} from '@876/projects/contracts'

import { projects } from '@/lib/clients/projects'
import { Badge } from '@/design-system/primitives/badge'
import type { StatusTone } from '@/features/projects/status-tones'
import { Callout } from '@/design-system/data/callout'
import { Section, SectionHeader } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

const DELIVERY_TONE: Record<DeliveryState, StatusTone> = {
  'not-started': 'neutral',
  active: 'info',
  verifying: 'info',
  reviewing: 'info',
  'completed-evidence': 'positive',
  blocked: 'negative',
  'tracking-degraded': 'warning',
}

const WORKFLOW_TONE: Record<string, StatusTone> = {
  backlog: 'neutral',
  todo: 'neutral',
  'in-progress': 'info',
  'in-review': 'info',
  done: 'positive',
  canceled: 'neutral',
}

function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ')
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function evidenceParts(projection: IssueDeliveryProjection) {
  const evidence = projection.evidence
  const parts: string[] = []
  if (evidence.activeRunIds.length > 0)
    parts.push(
      plural(evidence.activeRunIds.length, 'active run', 'active runs')
    )
  if (evidence.completedRunIds.length > 0)
    parts.push(
      plural(evidence.completedRunIds.length, 'completed run', 'completed runs')
    )
  if (evidence.openPullRequests.length > 0)
    parts.push(plural(evidence.openPullRequests.length, 'open PR', 'open PRs'))
  if (evidence.mergedPullRequests.length > 0)
    parts.push(
      plural(evidence.mergedPullRequests.length, 'merged PR', 'merged PRs')
    )
  const checks = evidence.verificationPassed + evidence.verificationFailed
  if (checks > 0)
    parts.push(
      `${evidence.verificationPassed} passed / ${evidence.verificationFailed} failed checks`
    )
  const tasks = evidence.semanticTasksPending + evidence.semanticTasksCompleted
  if (tasks > 0)
    parts.push(`${evidence.semanticTasksCompleted}/${tasks} tasks complete`)
  if (evidence.reportsPresent) parts.push('reports present')
  return parts
}

export async function IssueDeliveryProjectionData({
  orgId,
  issueRef,
  request,
}: {
  orgId: string
  issueRef: string
  /** A read already started by the page, so it is not made twice. */
  request?: ReturnType<typeof projects.delivery.issueProjection.forIssue>
}) {
  const result = await (request ??
    projects.delivery.issueProjection.forIssue(orgId, issueRef))
  if (result.error?.code === 'projects/delivery-disabled') return null
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Run state could not be loaded"
      >
        {result.error.message}
      </Callout>
    )

  const projection = result.data
  const parts = evidenceParts(projection)
  const acceptance = projection.acceptance.declared
    ? `declared, ${projection.acceptance.satisfied ? 'satisfied' : 'unsatisfied'}`
    : 'not declared'

  return (
    <Section aria-label="Run state" className="min-w-0">
      <SectionHeader title="Run state" />
      <Card>
        <CardContent>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-small inline-flex items-center gap-2">
              <span className="text-fg-muted">Workflow</span>
              <Badge
                variant="dot"
                tone={WORKFLOW_TONE[projection.workflowState] ?? 'neutral'}
              >
                {label(projection.workflowState)}
              </Badge>
            </span>
            <span className="text-small inline-flex items-center gap-2">
              <span className="text-fg-muted">Runs</span>
              <Badge
                variant="dot"
                tone={DELIVERY_TONE[projection.deliveryState]}
              >
                {label(projection.deliveryState)}
              </Badge>
            </span>
          </div>
          <p className="text-fg-muted text-small mt-2">
            {parts.length > 0 ? parts.join(' · ') : 'No run evidence yet.'}
          </p>
          <p className="text-fg-muted text-small mt-2">
            Acceptance: {acceptance}
            {projection.acceptance.requiredVerifications.length > 0
              ? ` (unresolved checks: ${projection.acceptance.requiredVerifications.join(', ')})`
              : ''}
          </p>
          {projection.scope.length > 0 ? (
            <p className="text-fg-muted text-caption mt-2 font-mono break-all">
              Scope: {projection.scope.join(', ')}
            </p>
          ) : null}
          {projection.unattributed.length > 0 ? (
            <p className="text-fg-muted text-caption mt-2 font-mono break-all">
              Unattributed:{' '}
              {projection.unattributed
                .map(
                  (candidate) =>
                    `${candidate.sha} (${plural(candidate.paths.length, 'path', 'paths')})`
                )
                .join(', ')}
            </p>
          ) : null}
          {projection.attributionStatus === 'unavailable' ? (
            <p className="text-fg-muted text-small mt-2">
              Attribution gaps have not been checked. Commit evidence is
              unavailable.
            </p>
          ) : null}
          {projection.drift ? (
            <p className="text-small mt-2 inline-flex items-center gap-2">
              <span className="text-fg-muted">Drift</span>
              <Badge variant="dot" tone="warning">
                {label(projection.drift)}
              </Badge>
            </p>
          ) : null}
          {projection.recommendedTransition ? (
            <p className="text-fg-muted text-small mt-2">
              Recommended: {label(projection.recommendedTransition.from)} →{' '}
              {label(projection.recommendedTransition.to)} (
              {label(projection.recommendedTransition.reasonCode)})
            </p>
          ) : null}
        </CardContent>
      </Card>
    </Section>
  )
}
