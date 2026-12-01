import Link from 'next/link'
import type { SoftwareModuleBook } from '@876/projects/contracts'
import { formatDate } from '@/features/projects/format-date'
import { DocsWhyPanel } from '@/features/docs/components/docs-why-panel'
import { DecisionLink } from '@/features/decisions/decision-link'
import { relationSentence } from '../module-words'
import { RuleCard } from './rule-card'
import { Card, CardContent } from '@/design-system/data/card'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function Heading({ children }: { children: string }) {
  return <h2 className="text-fg text-base font-semibold">{children}</h2>
}

function ModuleDecisionSummary({
  book,
  projectId,
}: {
  book: SoftwareModuleBook
  projectId: string
}) {
  const links = book.decisionLinks ?? []
  if (!links.length) return null
  const names = new Map([
    ...book.understanding.statements.map(
      ({ id, title }) => [id, title] as const
    ),
    ...book.settings.map(
      ({ setting, entity }) => [setting.id, entity.name] as const
    ),
  ])
  return (
    <section
      aria-label="Rule and setting decisions"
      className="flex flex-col gap-2"
    >
      <Heading>Rule and setting decisions</Heading>
      <ul className="flex flex-col gap-1 text-sm">
        {links.map((link) => (
          <li key={`${link.targetType}:${link.targetId}:${link.id}`}>
            {names.get(link.targetId)}
            {link.targetType === 'software-setting-default' ? ' default' : ''}
            {' · '}
            <DecisionLink projectId={projectId} decision={link} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function OverviewTab({
  book,
  projectId,
}: {
  book: SoftwareModuleBook
  projectId: string
}) {
  const { overview, entity } = book
  const uses = book.understanding.relations.filter((r) => r.direction === 'out')
  const usedBy = book.understanding.relations.filter(
    (r) => r.direction === 'in'
  )
  const decisionByTitle = new Map(
    book.understanding.statements.flatMap((statement) => {
      const link = book.decisionLinks?.find(
        (item) =>
          item.targetType === 'statement' && item.targetId === statement.id
      )
      return link ? [[statement.title, link] as const] : []
    })
  )
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Purpose" className="flex flex-col gap-2">
        <Heading>Purpose</Heading>
        <p>{overview.purpose ?? 'No purpose has been written yet.'}</p>
      </section>
      {overview.whatItDoes.length > 0 ? (
        <section aria-label="What it does" className="flex flex-col gap-2">
          <Heading>What it does</Heading>
          <ul className="list-disc pl-5">
            {overview.whatItDoes.map((line) => {
              const decision = decisionByTitle.get(line)
              return (
                <li key={line}>
                  <span>{line}</span>
                  {decision ? (
                    <>
                      {' · '}
                      <DecisionLink projectId={projectId} decision={decision} />
                    </>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      {overview.doesNotDo.length > 0 ? (
        <section
          aria-label="What it does not do"
          className="flex flex-col gap-2"
        >
          <Heading>What it deliberately does not do</Heading>
          <ul className="list-disc pl-5">
            {overview.doesNotDo.map((line) => {
              const decision = decisionByTitle.get(line)
              return (
                <li key={line}>
                  <span>{line}</span>
                  {decision ? (
                    <>
                      {' · '}
                      <DecisionLink projectId={projectId} decision={decision} />
                    </>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
      {uses.length + usedBy.length > 0 ? (
        <section aria-label="How it connects" className="flex flex-col gap-3">
          <Heading>How it connects</Heading>
          <ul>
            {book.understanding.relations.map((relation) => (
              <li key={relation.id}>
                {relationSentence(
                  entity.name,
                  relation.type,
                  relation.direction,
                  relation.entityName
                )}
              </li>
            ))}
          </ul>
          <div
            className="grid grid-cols-1 items-center gap-2 text-center sm:grid-cols-[1fr_auto_1fr]"
            role="img"
            aria-label={`${entity.name} is used by ${usedBy.length} and uses ${uses.length}`}
          >
            <p className="border-line rounded-control text-small border p-2">
              {usedBy.length > 0
                ? usedBy.map((r) => r.entityName).join(', ')
                : 'Nothing else'}
            </p>
            <p className="font-medium">{entity.name}</p>
            <p className="border-line rounded-control text-small border p-2">
              {uses.length > 0
                ? uses.map((r) => r.entityName).join(', ')
                : 'Nothing else'}
            </p>
          </div>
        </section>
      ) : null}
      <ModuleDecisionSummary book={book} projectId={projectId} />
      {book.why && book.why.decisions.length > 0 ? (
        <DocsWhyPanel data={book.why} projectId={projectId} />
      ) : null}
    </div>
  )
}

export function RulesTab({
  book,
  projectId,
  canAct,
}: {
  book: SoftwareModuleBook
  projectId: string
  canAct: boolean
}) {
  const { statements, examples, issues } = book.understanding
  return (
    <div className="flex flex-col gap-4">
      {statements.map((statement) => (
        <RuleCard
          key={statement.id}
          statement={statement}
          examples={examples.filter(
            (example) => example.statementId === statement.id
          )}
          proofs={book.statementProofs.filter(
            (proof) => proof.statementId === statement.id
          )}
          bindings={book.statementBindings.filter(
            (binding) => binding.statementId === statement.id
          )}
          issue={issues.find((issue) => issue.id === statement.issueId) ?? null}
          decision={book.decisionLinks?.find(
            (link) =>
              link.targetType === 'statement' && link.targetId === statement.id
          )}
          projectId={projectId}
          entityRef={book.entity.key}
          canAct={canAct}
        />
      ))}
    </div>
  )
}

export function FlowsTab({ book }: { book: SoftwareModuleBook }) {
  return (
    <div className="flex flex-col gap-6">
      {book.lifecycles.map(({ entity, lifecycle }) => {
        const label = new Map(lifecycle.states.map((s) => [s.key, s.label]))
        const allowed = lifecycle.transitions.filter((t) => t.allowed)
        const refused = lifecycle.transitions.filter((t) => !t.allowed)
        return (
          <Card key={entity.id}>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-base font-semibold">{entity.name}</h2>
              <h3 className="text-fg-muted text-caption font-medium">States</h3>
              <ul className="text-small">
                {lifecycle.states.map((state) => (
                  <li key={state.id}>
                    <strong>{state.label}</strong>
                    {state.terminal ? ' (final)' : ''}
                    {state.derived ? ' (worked out, not set)' : ''}:{' '}
                    {state.meaning}
                  </li>
                ))}
              </ul>
              {allowed.length > 0 ? (
                <>
                  <h3 className="text-fg-muted text-caption font-medium">
                    Moves
                  </h3>
                  <ul className="text-small">
                    {allowed.map((t) => (
                      <li key={t.id}>
                        From {label.get(t.from) ?? t.from} to{' '}
                        {label.get(t.to) ?? t.to} when {t.trigger}.
                        {t.guard ? ` Only if ${t.guard}.` : ''}
                        {t.permission ? ` Needs ${t.permission}.` : ''}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {refused.length > 0 ? (
                <>
                  <h3 className="text-fg-muted text-caption font-medium">
                    Not allowed
                  </h3>
                  <ul className="text-small">
                    {refused.map((t) => (
                      <li key={t.id}>
                        From {label.get(t.from) ?? t.from} to{' '}
                        {label.get(t.to) ?? t.to}.
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

const EFFECT: Record<string, string> = {
  none: 'No effect on existing records',
  'new-only': 'Only new records use the new value',
  all: 'Existing records change too',
}

export function SettingsTab({
  book,
  projectId,
}: {
  book: SoftwareModuleBook
  projectId: string
}) {
  return (
    <div className="flex flex-col gap-4">
      {book.settings.map(({ entity, setting, needsReview }) => (
        <Card key={setting.id}>
          <CardContent>
            <h2
              id={`setting-${setting.id}`}
              className="text-base font-semibold"
            >
              {entity.name}
            </h2>
            {needsReview ? (
              <p className="text-warn text-small">Needs review</p>
            ) : null}
            {book.decisionLinks
              ?.filter(
                (link) =>
                  link.targetType === 'software-setting' &&
                  link.targetId === setting.id
              )
              .map((link) => (
                <p key={link.id} className="text-small">
                  <DecisionLink projectId={projectId} decision={link} />
                </p>
              ))}
            <dl className="text-small mt-2 grid gap-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-fg-muted">Applies to</dt>
              <dd>{setting.scope}</dd>
              <dt className="text-fg-muted">Default</dt>
              <dd>
                {setting.defaultValue === null
                  ? 'None'
                  : JSON.stringify(setting.defaultValue)}
                {book.decisionLinks
                  ?.filter(
                    (link) =>
                      link.targetType === 'software-setting-default' &&
                      link.targetId === setting.id
                  )
                  .map((link) => (
                    <span key={link.id} className="block">
                      <DecisionLink projectId={projectId} decision={link} />
                    </span>
                  ))}
              </dd>
              <dt className="text-fg-muted">When it changes</dt>
              <dd>
                {EFFECT[setting.effectOnExisting] ?? setting.effectOnExisting}
              </dd>
              <dt className="text-fg-muted">Who can change it</dt>
              <dd>{setting.changePermission ?? 'Not stated'}</dd>
            </dl>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function TechnicalTab({
  book,
  projectId,
}: {
  book: SoftwareModuleBook
  projectId: string
}) {
  const base = `/projects/${encodeURIComponent(projectId)}`
  const data = book.relations.filter((r) =>
    ['owns-data', 'reads-from', 'writes-to'].includes(r.type)
  )
  return (
    <div className="flex flex-col gap-6">
      {book.children.length > 0 ? (
        <section aria-label="Parts" className="flex flex-col gap-2">
          <Heading>Services and packages inside</Heading>
          <ul>
            {book.children.map((child) => (
              <li key={child.id}>
                <Link
                  href={`${base}/software/${encodeURIComponent(child.key)}`}
                  className={linkClass}
                >
                  {child.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.length > 0 ? (
        <section aria-label="Data" className="flex flex-col gap-2">
          <Heading>Data ownership</Heading>
          <ul>
            {data.map((r) => (
              <li key={r.id}>
                {relationSentence(
                  book.entity.name,
                  r.type,
                  r.fromEntityId === book.entity.id ? 'out' : 'in',
                  r.relatedEntity.name
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {book.bindings.length > 0 ? (
        <section aria-label="Code" className="flex flex-col gap-2">
          <Heading>Code</Heading>
          <ul>
            {book.bindings.map((binding) => (
              <li key={binding.id}>
                {binding.source?.permalink ? (
                  <a
                    href={binding.source.permalink}
                    className={`${linkClass} font-mono`}
                  >
                    {binding.binding.locator}
                  </a>
                ) : (
                  <code>{binding.binding.locator}</code>
                )}{' '}
                <span className="text-fg-muted text-small">
                  {binding.role}
                  {binding.freshness === 'current'
                    ? ''
                    : `, ${binding.freshness}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {book.docsPages.length > 0 ? (
        <section aria-label="Documentation" className="flex flex-col gap-2">
          <Heading>Documentation</Heading>
          <ul>
            {book.docsPages.map((page) => (
              <li key={page.id}>
                <Link
                  href={`${base}/docs/${page.key.split('/').map(encodeURIComponent).join('/')}`}
                  className={linkClass}
                >
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ModuleDecisionSummary book={book} projectId={projectId} />
      {book.why && book.why.decisions.length > 0 ? (
        <DocsWhyPanel data={book.why} projectId={projectId} />
      ) : null}
    </div>
  )
}

export function HistoryTab({ book }: { book: SoftwareModuleBook }) {
  const { changes, issues } = book.understanding
  return (
    <div className="flex flex-col gap-6">
      {changes.length > 0 ? (
        <section aria-label="Behaviour changes" className="flex flex-col gap-2">
          <Heading>What changed</Heading>
          <ul className="flex flex-col gap-3">
            {changes.map((change) => (
              <li key={change.id}>
                <p>
                  {change.category[0]!.toUpperCase()}
                  {change.category.slice(1)}: {change.summary}
                </p>
                <p className="text-fg-muted text-small">
                  {formatDate(change.createdAt)}
                  {change.needsReview
                    ? ' · Waiting for a person to read it'
                    : ''}
                  {change.pullRequest ? ` · ${change.pullRequest}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {issues.length > 0 ? (
        <section aria-label="Issues" className="flex flex-col gap-2">
          <Heading>Issues</Heading>
          <ul>
            {issues.map((issue) => (
              <li key={issue.id}>
                <Link
                  href={`/issues/${encodeURIComponent(issue.identifier)}`}
                  className={linkClass}
                >
                  {issue.identifier} {issue.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
