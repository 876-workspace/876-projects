import Link from 'next/link'
import { AppError } from '@876/ui/app-error'
import { Badge } from '@876/ui/badge'
import { Markdown } from '@876/ui/markdown'
import { IssueWorkspaceSection } from '@876/projects-ui/issue-workspace'
import { buildBriefLanes } from '@/features/delivery/lib/brief-lanes'
import { loadIssueDeliveryWorkspace } from '@/features/delivery/lib/load-issue-delivery'
import { DeliveryBriefList } from '@/features/delivery/components/delivery-brief-list'
import { DeliveryArtifactStrip } from '@/features/delivery/components/delivery-artifact-strip'
import { DeliveryDevelopmentBar } from '@/features/delivery/components/delivery-development-bar'
import { VerificationSummary } from '@/features/delivery/components/run-summary'
import { ExecutionAttribution } from '@/features/delivery/components/execution-attribution'

export async function IssueImplementationData({
  orgId,
  issueRef,
  runId,
}: {
  orgId: string
  issueRef: string
  runId?: string
}) {
  const { runs, detail } = await loadIssueDeliveryWorkspace(
    orgId,
    issueRef,
    runId
  )
  if (runs.error?.code === 'projects/delivery-disabled') return null
  return (
    <IssueWorkspaceSection id="delivery" title="Delivery">
      {runs.error ? (
        <AppError
          title="Delivery runs unavailable"
          error={runs.error}
          variant="banner"
        />
      ) : null}
      {!runs.error && !detail ? (
        <p className="text-muted-foreground text-sm">
          {runId ? 'Selected run unavailable.' : 'No implementation runs yet.'}
        </p>
      ) : null}
      {detail ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">
                Run #{detail.run.number} · {detail.run.title}
              </h3>
              <Badge variant="outline" className="mt-2 capitalize">
                {detail.run.status}
              </Badge>
            </div>
            <Link
              className="text-primary text-xs hover:underline"
              href={`/delivery/runs/${detail.run.id}`}
            >
              Open run audit view
            </Link>
          </div>
          <p className="text-muted-foreground text-xs">
            {detail.steps.data
              ? `${detail.steps.data.data.filter((step) => step.status === 'completed').length} / ${detail.steps.data.data.length} steps`
              : 'Steps unavailable'}{' '}
            · {detail.executions.data?.data.length ?? 'Unknown'} executions ·{' '}
            {detail.reports.data?.data.filter(
              (report) => report.status === 'final'
            ).length ?? 'Unknown'}{' '}
            final reports{detail.reports.data?.has_more ? ' on this page' : ''}{' '}
            ·{' '}
            {detail.checks.data ? (
              <VerificationSummary checks={detail.checks.data.data} />
            ) : (
              'Checks unavailable'
            )}
          </p>
          {runs.data && runs.data.data.length > 1 ? (
            <details>
              <summary className="text-primary cursor-pointer text-xs">
                Run history / choose run
              </summary>
              <nav
                aria-label="Implementation runs"
                className="mt-2 flex flex-wrap gap-3 text-xs"
              >
                {[...runs.data.data]
                  .sort((a, b) => b.number - a.number)
                  .map((run) => (
                    <Link
                      key={run.id}
                      aria-current={
                        run.id === detail.run.id ? 'true' : undefined
                      }
                      className="hover:underline"
                      href={`/issues/${encodeURIComponent(issueRef)}?run=${encodeURIComponent(run.id)}#delivery`}
                    >
                      Run #{run.number} · {run.status}
                    </Link>
                  ))}
              </nav>
            </details>
          ) : null}
          {[
            detail.steps.error,
            detail.briefs.error,
            detail.executions.error,
            detail.reports.error,
            detail.checks.error,
            detail.decisions.error,
            detail.development.error,
            detail.wikiPages.error,
            detail.repositoryLinks.error,
            detail.repositories.error,
          ].map((error, index) =>
            error ? (
              <AppError
                key={index}
                title="Some Delivery evidence is unavailable"
                error={error}
                variant="banner"
              />
            ) : null
          )}
          <DeliveryDevelopmentBar
            run={detail.run}
            repositories={(detail.repositories.data?.data ?? []).filter(
              (repo) =>
                detail.repositoryLinks.data?.data.some(
                  (link) => link.repositoryId === repo.id
                )
            )}
            links={(detail.development.data?.data ?? []).filter(
              (link) =>
                link.implementationRunId === detail.run.id ||
                detail.executions.data?.data.some(
                  (execution) => execution.id === link.agentExecutionId
                )
            )}
          />
          {!detail.wikiPages.error ? (
            <DeliveryArtifactStrip
              executions={detail.executions.data?.data ?? []}
              pages={detail.wikiPages.data?.data ?? []}
              hasMore={detail.wikiPages.data?.has_more}
              runId={detail.run.id}
            />
          ) : null}
          <section>
            <h3 className="text-sm font-semibold">Delegation</h3>
            {!detail.briefs.error ? (
              <DeliveryBriefList
                lanes={buildBriefLanes(
                  detail.briefs.data?.data ?? [],
                  detail.executions.data?.data ?? [],
                  detail.reports.data?.data ?? [],
                  detail.checks.data?.data ?? []
                )}
              />
            ) : null}
            {detail.reports.data?.has_more ? (
              <p className="text-muted-foreground text-xs">
                Report history is limited to the latest 100 records. Open the
                run audit view for older evidence.
              </p>
            ) : null}
          </section>
          {(detail.executions.data?.data ?? []).some(
            (execution) => !execution.briefId
          ) ? (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Run agents</h3>
              {detail.executions.data?.data
                .filter((execution) => !execution.briefId)
                .map((execution) => (
                  <ExecutionAttribution
                    key={execution.id}
                    execution={execution}
                  />
                ))}
            </section>
          ) : null}
          <section>
            <h3 className="mb-3 text-sm font-semibold">Verification</h3>
            {detail.checks.data?.data.length ? (
              <ul className="space-y-2 text-sm">
                {detail.checks.data.data.map((check) => (
                  <li key={check.id}>
                    {check.name}{' '}
                    <span className="text-muted-foreground">
                      · {check.status}
                    </span>
                    {check.testCount !== null ? (
                      <span className="text-muted-foreground ml-2 text-xs">
                        {check.testCount} tests
                      </span>
                    ) : null}
                    {check.summary ? (
                      <p className="text-muted-foreground text-xs">
                        {check.summary}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : !detail.checks.error ? (
              <p className="text-muted-foreground text-sm">
                No verification recorded.
              </p>
            ) : null}
          </section>
          {detail.decisions.data?.data.length ? (
            <section>
              <h3 className="mb-3 text-sm font-semibold">Decisions</h3>
              {detail.decisions.data.data.map((decision) => (
                <details key={decision.id} className="border-b py-2">
                  <summary className="cursor-pointer text-sm">
                    {decision.title} · {decision.status}
                  </summary>
                  <Markdown content={decision.decisionMarkdown} />
                </details>
              ))}
            </section>
          ) : null}
        </div>
      ) : null}
    </IssueWorkspaceSection>
  )
}
