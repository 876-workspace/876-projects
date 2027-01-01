import { recordDisplayName } from '@/lib/records/display-name'
import Link from 'next/link'
import { Fragment } from 'react'
import type {
  Decision,
  DecisionHistory,
  DecisionImpact,
  DecisionReferences,
} from '@876/projects/contracts'
import type { DeliveryApproval } from '@876/projects'
import { Markdown } from '@/components/ui/components/markdown'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@/features/projects/format-date'
import { GlossaryAnnotatedText } from '@/features/glossary/glossary-annotated-text'
import { GlossaryContextProvider } from '@/features/glossary/glossary-context'
import type { GlossaryTermEntry } from '@/features/glossary/glossary-matcher'
import { DecisionContextProvider } from './decision-context'
import { decisionStatusLabel, decisionStatusTone } from './decision-status'
import { SectionHeader } from '@/components/patterns/section'
import { Card } from '@/design-system/data/card'

export type DecisionRecordViewProps = {
  projectId: string
  decision: Decision
  references: DecisionReferences
  history: DecisionHistory
  impact: DecisionImpact
  glossaryTerms?: readonly GlossaryTermEntry[]
  /** The approval that accepted the Decision, when one did and it was read. */
  approval?: DeliveryApproval | null
}

/** What an acceptance rests on; null for a Decision that does not say. */
function acceptanceBasis(
  decision: Decision,
  approval: DeliveryApproval | null
): string | null {
  if (decision.acceptedVia === 'person') return 'Accepted directly by a person'
  if (decision.acceptedVia === 'delivered')
    return 'Accepted because its phase was delivered'
  if (decision.acceptedVia !== 'approval') return null
  if (!approval) return 'Accepted by an approval'
  const who = approval.approvedByName ?? approval.approvedByUserId
  const how =
    approval.via === 'chat'
      ? `in chat, recorded by ${approval.recordedByExecutionId}`
      : 'in the web app'
  return `Accepted by the approval of ${who} on ${formatDate(approval.createdAt)}, given ${how}`
}

const TARGET_LABEL: Record<string, string> = {
  plan: 'Plan',
  'plan-document': 'plan-document',
  phase: 'Phase',
  brief: 'Brief',
  issue: 'Issue',
  goal: 'Goal',
  doc: 'Doc',
  'software-entity': 'Software entity',
  'software-setting': 'Setting',
  'software-setting-default': 'Setting default',
  'code-path': 'repository path',
  'pull-request': 'Pull request',
  decision: 'Decision',
  execution: 'Execution',
  report: 'Report',
  release: 'Release',
}

const IMPACT_GROUPS = [
  ['docs', 'Docs'],
  ['briefs', 'Briefs'],
  ['issues', 'Issues'],
  ['goals', 'Goals'],
  ['plans', 'Plans'],
  ['phases', 'Phases'],
  ['softwareEntities', 'Software entities'],
  ['codePaths', 'Repository paths'],
  ['pullRequests', 'Pull requests'],
  ['conflicts', 'Conflicts'],
] as const

const DEPENDENT_LABELS = {
  statement: 'Rule',
  setting: 'Setting',
  'setting-default': 'Setting default',
  doc: 'Docs page',
  test: 'Test',
} as const

function ReferenceList({
  title,
  items,
}: {
  title: string
  items: DecisionReferences['references']
}) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="text-caption text-fg-muted font-medium">{title}</p>
      <ul className="flex flex-col gap-1 text-sm">
        {items.map((reference) => (
          <li key={reference.id}>
            {/* A phase's label already starts with "Phase N". */}
            {reference.targetType === 'phase' && reference.label
              ? null
              : `${TARGET_LABEL[reference.targetType] ?? reference.targetType}: `}
            {reference.targetType === 'code-path' ? (
              <code>{reference.targetId}</code>
            ) : (
              recordDisplayName(
                reference.label,
                'Reference unavailable',
                reference.targetId
              )
            )}
            {' · '}
            {reference.relation}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DecisionRecordView({
  projectId,
  decision,
  references,
  history,
  impact,
  glossaryTerms = [],
  approval = null,
}: DecisionRecordViewProps) {
  const basis = acceptanceBasis(decision, approval)
  const displayId = decision.displayId ?? decision.id
  const gitPath =
    decision.knowledgeSource?.path ?? decision.sourceRef ?? '.agents/adr/'
  const isGitOwned =
    decision.provenance === 'git' || Boolean(decision.knowledgeSource)
  const impactGroups = IMPACT_GROUPS.filter(([key]) => impact[key].length > 0)
  const revisions = [...history.revisions].sort(
    (a, b) => b.revision - a.revision
  )
  const hasLinks =
    references.references.length > 0 || references.referencedBy.length > 0

  return (
    <GlossaryContextProvider
      value={{
        projectId,
        glossaryHref: `/projects/${encodeURIComponent(projectId)}/glossary`,
        terms: glossaryTerms,
      }}
    >
      <DecisionContextProvider value={{ projectId }}>
        <div className="flex flex-col gap-8">
          <section aria-label="Overview" className="flex flex-col gap-3">
            <SectionHeader title="Overview" />
            <Card className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-fg text-base font-semibold">
                    {displayId} {decision.title}
                  </h2>
                  {decision.category ? (
                    <span className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 text-xs">
                      {decision.category}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {decision.knowledgeSource?.state === 'missing' ? (
                    <Badge tone="warning">Missing in Git</Badge>
                  ) : decision.knowledgeSource?.state === 'conflict' ? (
                    <Badge tone="warning">Parse error in Git</Badge>
                  ) : null}
                  <Badge tone={decisionStatusTone(decision.status)}>
                    {decisionStatusLabel(decision.status)}
                  </Badge>
                </div>
              </div>
              {decision.phases?.length ? (
                <p className="text-fg-muted text-xs">
                  Applies to{' '}
                  {decision.phases.map((phase, index) => (
                    <Fragment key={phase.id}>
                      {index > 0 ? ', ' : null}
                      {decision.planId ? (
                        <Link
                          href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(decision.planId)}/phases`}
                          className="underline underline-offset-4"
                        >
                          Phase {phase.number} · {phase.title}
                        </Link>
                      ) : (
                        `Phase ${phase.number} · ${phase.title}`
                      )}
                    </Fragment>
                  ))}
                </p>
              ) : null}
              {decision.decidedAt !== null ? (
                <p className="text-fg-muted text-xs">
                  Decided {formatDate(decision.decidedAt)}
                  {decision.decidedByExecutionId
                    ? ' by an agent session'
                    : decision.decidedByUserId
                      ? ' by a person'
                      : ''}
                </p>
              ) : null}
              {basis ? <p className="text-fg-muted text-xs">{basis}</p> : null}
              {decision.changedSinceAccepted ? (
                <p className="text-fg text-xs font-medium">
                  Changed since it was accepted
                </p>
              ) : null}
              {isGitOwned ? (
                <p className="text-fg-muted text-xs">
                  Read-only in Projects · Owned by Git file{' '}
                  <code className="font-mono">{gitPath}</code>. Edit{' '}
                  <code className="font-mono">{gitPath}</code> in the repository
                  instead.
                </p>
              ) : decision.provenance === 'imported' && decision.sourceRef ? (
                <p className="text-fg-muted text-xs">
                  Imported from {decision.sourceRef}
                </p>
              ) : null}
            </Card>
          </section>

          <section aria-label="Decision" className="flex flex-col gap-3">
            <SectionHeader title="Decision" />
            <Card className="flex flex-col gap-4 p-4">
              {decision.bodyMarkdown.trim() ? (
                <div>
                  <Markdown content={decision.bodyMarkdown} />
                </div>
              ) : null}
              {decision.alternatives.length > 0 ? (
                <div>
                  <h3 className="text-fg text-sm font-semibold">
                    Considered options
                  </h3>
                  <ul className="mt-1 list-disc pl-5 text-sm">
                    {decision.alternatives.map((alternative) => (
                      <li key={alternative.option}>
                        <strong>{alternative.option}</strong>
                        {': '}
                        <GlossaryAnnotatedText>
                          {alternative.reason}
                        </GlossaryAnnotatedText>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {decision.consequencesMarkdown.trim() ? (
                <div>
                  <h3 className="text-fg text-sm font-semibold">
                    Consequences
                  </h3>
                  <Markdown content={decision.consequencesMarkdown} />
                </div>
              ) : null}
            </Card>
          </section>

          {impact.dependents?.length ? (
            <section aria-label="Dependents" className="flex flex-col gap-3">
              <SectionHeader title="Dependents" />
              <Card className="p-4">
                <ul className="flex flex-col gap-2 text-sm">
                  {impact.dependents.map((item) => (
                    <li key={`${item.type}:${item.id}`}>
                      {DEPENDENT_LABELS[item.type]}
                      {' · '}
                      {item.href ? (
                        <Link
                          href={item.href}
                          className="underline underline-offset-4"
                        >
                          {item.label}
                        </Link>
                      ) : (
                        item.label
                      )}
                      {item.status ? ` · ${item.status}` : null}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}

          <section aria-label="Links" className="flex flex-col gap-3">
            <SectionHeader title="Links" />
            <Card className="flex flex-col gap-3 p-4">
              {hasLinks ? (
                <>
                  <ReferenceList
                    title="References"
                    items={references.references}
                  />
                  <ReferenceList
                    title="Referenced by"
                    items={references.referencedBy}
                  />
                </>
              ) : (
                <p className="text-fg-muted text-xs">No links yet.</p>
              )}
            </Card>
          </section>

          <section aria-label="History" className="flex flex-col gap-3">
            <SectionHeader title="History" />
            <Card className="flex flex-col gap-3 p-4">
              <ul className="flex flex-col gap-2 text-sm">
                {revisions.map((revision) => (
                  <li key={revision.id}>
                    Revision {revision.revision} ·{' '}
                    {formatDate(revision.createdAt)}
                    {revision.note ? ` · ${revision.note}` : ''}
                  </li>
                ))}
              </ul>
              {history.supersedes.length > 0 ? (
                <p className="text-xs">
                  Replaces{' '}
                  {history.supersedes
                    .map((item) => item.displayId ?? item.id)
                    .join(', ')}
                  .
                </p>
              ) : null}
              {history.supersededBy ? (
                <p className="text-xs">
                  {decision.status === 'superseded'
                    ? 'Superseded by '
                    : 'Proposed replacement '}
                  {history.supersededBy.displayId ?? history.supersededBy.id}.
                </p>
              ) : null}
            </Card>
          </section>

          {impactGroups.length || !impact.dependents?.length ? (
            <section aria-label="Impact" className="flex flex-col gap-3">
              <SectionHeader title="Impact" />
              <Card className="flex flex-col gap-3 p-4">
                {impactGroups.length === 0 ? (
                  <p className="text-fg-muted text-xs">
                    Nothing links to {displayId} yet.
                  </p>
                ) : (
                  impactGroups.map(([key, title]) => (
                    <div key={key}>
                      <p className="text-caption text-fg-muted font-medium">
                        {title}
                      </p>
                      <ul className="text-sm">
                        {impact[key].map((item) => (
                          <li key={`${item.type}:${item.id}`}>
                            {item.label}
                            {item.status ? ` · ${item.status}` : ''}
                            {' · '}
                            {item.relation}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </Card>
            </section>
          ) : null}
        </div>
      </DecisionContextProvider>
    </GlossaryContextProvider>
  )
}
