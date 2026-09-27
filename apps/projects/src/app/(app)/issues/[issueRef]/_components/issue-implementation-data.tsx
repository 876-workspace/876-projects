import {
  findDeliveryHarness,
  findDeliveryModel,
  findDeliveryRoute,
  resolveDeliveryModelIconKey,
} from '@876/projects/delivery-catalog'
import type { AgentExecution, ImplementationRun } from '@876/projects/contracts'
import { AppError } from '@876/ui/app-error'
import { Badge } from '@876/ui/badge'

import { AiMark } from '@/features/delivery/components/ai-mark'
import { projects } from '@/lib/clients/projects'

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline'

const RUN_BADGE: Record<ImplementationRun['status'], BadgeVariant> = {
  proposed: 'outline',
  planning: 'secondary',
  ready: 'secondary',
  implementing: 'default',
  verifying: 'default',
  blocked: 'destructive',
  completed: 'secondary',
  canceled: 'outline',
  failed: 'destructive',
}

const CHECK_MARK: Record<string, string> = {
  passed: '✓',
  failed: '✗',
  skipped: '–',
  pending: '○',
}

function label(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ')
}

/** One execution's provenance: harness, then model, with the route it used. */
function ExecutionAgent({ execution }: { execution: AgentExecution }) {
  const harness = execution.harnessKey
    ? findDeliveryHarness(execution.harnessKey)
    : null
  const model = execution.modelKey
    ? findDeliveryModel(execution.modelKey)
    : null
  const route = execution.routeKey
    ? findDeliveryRoute(execution.routeKey)
    : null
  const harnessName = harness?.name ?? execution.harnessKey ?? 'Unknown harness'
  const modelName =
    model?.name ?? execution.rawModelIdentifier ?? execution.modelKey ?? null
  const via = route?.name ?? execution.rawProfile

  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <AiMark iconKey={harness?.iconKey} name={harnessName} />
      <span className="font-medium">{harnessName}</span>
      {modelName ? (
        <>
          <AiMark
            iconKey={model ? resolveDeliveryModelIconKey(model) : undefined}
            name={modelName}
          />
          <span>{modelName}</span>
        </>
      ) : null}
      {via && via !== 'Native' ? (
        <span className="text-muted-foreground">via {via}</span>
      ) : null}
      {execution.reasoningEffort ? (
        <span className="text-muted-foreground">
          · {execution.reasoningEffort}
        </span>
      ) : null}
      <span className="text-muted-foreground">· {label(execution.role)}</span>
      {execution.accepted ? <Badge variant="secondary">Accepted</Badge> : null}
    </li>
  )
}

/**
 * The issue's Delivery summary: the latest implementation run with its steps,
 * the agents that worked on it, and its verification checks. Renders nothing
 * when the organization has not enabled Delivery.
 */
export async function IssueImplementationData({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const runsResult = await projects.delivery.runs.list(orgId, issueRef)
  if (runsResult.error?.code === 'projects/delivery-disabled') return null
  if (runsResult.error)
    return (
      <AppError
        title="Implementation runs could not be loaded"
        error={runsResult.error}
        variant="banner"
      />
    )

  const runs = runsResult.data.data
  const run = runs.reduce<ImplementationRun | null>(
    (latest, candidate) =>
      !latest || candidate.number > latest.number ? candidate : latest,
    null
  )

  if (!run)
    return (
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Implementation</h2>
        <p className="text-muted-foreground text-sm">No implementation runs</p>
      </section>
    )

  const [stepsResult, executionsResult, checksResult] = await Promise.all([
    projects.delivery.steps.list(orgId, run.id),
    projects.delivery.executions.list(orgId, run.id),
    projects.delivery.verificationChecks.list(orgId, run.id),
  ])
  const loadError =
    stepsResult.error ?? executionsResult.error ?? checksResult.error
  const steps = stepsResult.data?.data ?? []
  const executions = executionsResult.data?.data ?? []
  const checks = checksResult.data?.data ?? []
  const completedSteps = steps.filter((step) => step.status === 'completed')

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Implementation</h2>
        <span className="text-muted-foreground text-sm">Run #{run.number}</span>
        <Badge variant={RUN_BADGE[run.status]}>{label(run.status)}</Badge>
        {runs.length > 1 ? (
          <span className="text-muted-foreground text-xs">
            {runs.length - 1} earlier {runs.length - 1 === 1 ? 'run' : 'runs'}
          </span>
        ) : null}
      </div>

      <div className="text-sm">
        <p className="font-medium">{run.title}</p>
        {run.workingBranch ? (
          <p className="text-muted-foreground font-mono text-xs">
            {run.workingBranch}
            {run.baseBranch ? ` → ${run.baseBranch}` : ''}
          </p>
        ) : null}
      </div>

      {loadError ? (
        <AppError
          title="Some implementation details could not be loaded"
          error={loadError}
          variant="banner"
        />
      ) : null}

      {steps.length > 0 ? (
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium">
            Steps{' '}
            <span className="text-muted-foreground font-normal tabular-nums">
              {completedSteps.length} / {steps.length}
            </span>
          </h3>
          <ol className="space-y-1 text-sm">
            {steps.map((step) => (
              <li key={step.id} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="text-muted-foreground w-4 text-center"
                >
                  {step.status === 'completed' ? '✓' : '○'}
                </span>
                <span
                  className={
                    step.status === 'completed' ? 'text-muted-foreground' : ''
                  }
                >
                  {step.title}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {executions.length > 0 ? (
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium">Agents</h3>
          <ul className="space-y-1.5">
            {executions.map((execution) => (
              <ExecutionAgent key={execution.id} execution={execution} />
            ))}
          </ul>
        </div>
      ) : null}

      {checks.length > 0 ? (
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium">Verification</h3>
          <ul className="space-y-1 text-sm">
            {checks.map((check) => (
              <li key={check.id} className="flex items-center gap-2">
                <span
                  aria-label={check.status}
                  className={
                    check.status === 'failed'
                      ? 'text-destructive w-4 text-center'
                      : 'text-muted-foreground w-4 text-center'
                  }
                >
                  {CHECK_MARK[check.status] ?? '○'}
                </span>
                <span>{check.name}</span>
                {check.testCount !== null ? (
                  <span className="text-muted-foreground tabular-nums">
                    {check.testCount} tests
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
