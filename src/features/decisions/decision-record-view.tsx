import type {
  Decision,
  DecisionHistory,
  DecisionImpact,
  DecisionReferences,
} from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeader } from '@/design-system/primitives/projects-section-header'
import { formatDate } from '@/features/projects/format-date'
import { DecisionContextProvider } from './decision-context'
import { decisionStatusLabel, decisionStatusTone } from './decision-status'

export type DecisionRecordViewProps = {
  projectId: string
  decision: Decision
  references: DecisionReferences
  history: DecisionHistory
  impact: DecisionImpact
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
            {TARGET_LABEL[reference.targetType] ?? reference.targetType}
            {': '}
            {reference.targetType === 'code-path' ? (
              <code>{reference.targetId}</code>
            ) : (
              (reference.label ?? reference.targetId)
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
}: DecisionRecordViewProps) {
  const displayId = decision.displayId ?? decision.id
  const body: [string, string][] = [
    ['Context', decision.contextMarkdown],
    ['Decision', decision.decisionMarkdown],
    ['Rationale', decision.rationaleMarkdown],
    ['Consequences', decision.consequencesMarkdown],
    ['Verification', decision.verificationMarkdown],
  ]
  const impactGroups = IMPACT_GROUPS.filter(([key]) => impact[key].length > 0)
  const revisions = [...history.revisions].sort(
    (a, b) => b.revision - a.revision
  )
  const hasLinks =
    references.references.length > 0 || references.referencedBy.length > 0

  return (
    <DecisionContextProvider value={{ projectId }}>
      <div className="flex flex-col gap-8">
        <section aria-label="Overview" className="flex flex-col gap-3">
          <ProjectsSectionHeader title="Overview" />
          <ProjectsCard className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-fg text-base font-semibold">
                {displayId} {decision.title}
              </h2>
              <StatusChip tone={decisionStatusTone(decision.status)}>
                {decisionStatusLabel(decision.status)}
              </StatusChip>
            </div>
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
            {decision.provenance === 'imported' && decision.sourceRef ? (
              <p className="text-fg-muted text-xs">
                Imported from {decision.sourceRef}
              </p>
            ) : null}
          </ProjectsCard>
        </section>

        <section aria-label="Decision" className="flex flex-col gap-3">
          <ProjectsSectionHeader title="Decision" />
          <ProjectsCard className="flex flex-col gap-4 p-4">
            {body.map(([title, markdown]) =>
              markdown.trim() ? (
                <div key={title}>
                  <h3 className="text-fg text-sm font-semibold">{title}</h3>
                  <Markdown content={markdown} />
                </div>
              ) : null
            )}
            {decision.alternatives.length > 0 ? (
              <div>
                <h3 className="text-fg text-sm font-semibold">Alternatives</h3>
                <ul className="list-disc pl-5 text-sm">
                  {decision.alternatives.map((alternative) => (
                    <li key={alternative.option}>
                      <strong>{alternative.option}</strong>
                      {': '}
                      {alternative.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </ProjectsCard>
        </section>

        <section aria-label="Links" className="flex flex-col gap-3">
          <ProjectsSectionHeader title="Links" />
          <ProjectsCard className="flex flex-col gap-3 p-4">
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
          </ProjectsCard>
        </section>

        <section aria-label="History" className="flex flex-col gap-3">
          <ProjectsSectionHeader title="History" />
          <ProjectsCard className="flex flex-col gap-3 p-4">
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
                Superseded by{' '}
                {history.supersededBy.displayId ?? history.supersededBy.id}.
              </p>
            ) : null}
          </ProjectsCard>
        </section>

        <section aria-label="Impact" className="flex flex-col gap-3">
          <ProjectsSectionHeader title="Impact" />
          <ProjectsCard className="flex flex-col gap-3 p-4">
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
          </ProjectsCard>
        </section>
      </div>
    </DecisionContextProvider>
  )
}
