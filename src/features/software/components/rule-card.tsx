import Link from 'next/link'
import type {
  ModuleBookProof,
  ModuleBookStatementBinding,
  SoftwareExample,
  SoftwareModuleBook,
  SoftwareStatement,
} from '@876/projects/contracts'
import { Badge } from '@/design-system/primitives/badge'
import { DecisionLink } from '@/features/decisions/decision-link'
import { statementFactWords } from '../module-words'
import { RuleActions } from './rule-actions'
import { Card, CardContent } from '@/design-system/data/card'

type Issue = SoftwareModuleBook['understanding']['issues'][number]

export function ExampleFields({ example }: { example: SoftwareExample }) {
  return (
    <div className="border-line rounded-control border p-3">
      <p className="text-small font-medium">{example.title}</p>
      <dl className="text-small mt-2 grid gap-1 sm:grid-cols-[8rem_1fr]">
        <dt className="text-fg-muted">Starting point</dt>
        <dd>{example.given}</dd>
        <dt className="text-fg-muted">Action</dt>
        <dd>{example.when}</dd>
        <dt className="text-fg-muted">Expected result</dt>
        <dd>{example.then}</dd>
      </dl>
      {example.confirmedAt === null ? (
        <p className="text-fg-muted text-caption mt-2">
          Not confirmed by a person yet
        </p>
      ) : null}
    </div>
  )
}

/** One rule: the four facts as sentences, the code and the proof, then the owner's actions. */
export function RuleCard({
  statement,
  examples,
  proofs,
  bindings,
  issue,
  decision,
  projectId,
  entityRef,
  canAct,
}: {
  statement: SoftwareStatement
  examples: readonly SoftwareExample[]
  proofs: readonly ModuleBookProof[]
  bindings: readonly ModuleBookStatementBinding[]
  issue: Issue | null
  decision?: NonNullable<SoftwareModuleBook['decisionLinks']>[number]
  projectId: string
  entityRef: string
  canAct: boolean
}) {
  const latest = proofs[0]
  const words = statementFactWords(
    statement,
    latest !== undefined &&
      latest.status !== 'passed' &&
      !statement.facts.verified
  )
  const facts: Array<[string, string, keyof typeof words.tone]> = [
    ['Agreed', words.agreed, 'agreed'],
    ['Code', words.code, 'code'],
    ['Proof', words.proof, 'proof'],
    ['Reviewed', words.reviewed, 'reviewed'],
  ]
  const differs = statement.observed === 'differs'
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <article
          aria-labelledby={`rule-${statement.id}`}
          className="flex flex-col gap-3"
        >
          <h3 id={`rule-${statement.id}`} className="text-base font-semibold">
            {statement.title}
          </h3>
          {decision ? (
            <p className="text-small">
              <DecisionLink projectId={projectId} decision={decision} />
            </p>
          ) : null}
          {differs ? (
            <div
              className="grid gap-3 sm:grid-cols-2"
              role="group"
              aria-label="Agreed text and what the code does"
            >
              <div className="border-line rounded-control border p-3">
                <p className="text-fg-muted text-caption font-medium">
                  What was agreed
                </p>
                <p className="text-small mt-1">{statement.statement}</p>
              </div>
              <div className="border-bad/40 rounded-control border p-3">
                <p className="text-fg-muted text-caption font-medium">
                  What the code does
                </p>
                <p className="text-small mt-1">
                  {statement.observedText ?? 'Not described yet.'}
                </p>
              </div>
              <p className="text-small sm:col-span-2">
                {issue ? (
                  <>
                    Tracked in{' '}
                    <Link
                      href={`/issues/${encodeURIComponent(issue.identifier)}`}
                      className="underline underline-offset-4"
                    >
                      {issue.identifier} {issue.title}
                    </Link>
                  </>
                ) : (
                  'No Issue is linked yet.'
                )}
              </p>
            </div>
          ) : (
            <p className="text-small">{statement.statement}</p>
          )}
          {statement.why ? (
            <p className="text-fg-muted text-small">Why: {statement.why}</p>
          ) : null}
          {statement.question && statement.intent !== 'agreed' ? (
            <p className="text-small">
              Question: {statement.question}
              {statement.recommendedAnswer
                ? ` Recommended: ${statement.recommendedAnswer}`
                : ''}
            </p>
          ) : null}
          <dl className="grid gap-2 sm:grid-cols-2">
            {facts.map(([label, text, key]) => (
              <div key={label} className="flex items-baseline gap-2">
                <dt className="text-fg-muted text-caption w-20 shrink-0">
                  {label}
                </dt>
                <dd>
                  <Badge variant="dot" tone={words.tone[key]}>
                    {text}
                  </Badge>
                </dd>
              </div>
            ))}
          </dl>
          {proofs.length > 0 ? (
            <ul className="text-small text-fg-muted">
              {proofs.slice(0, 3).map((proof) => (
                <li key={proof.verificationId}>
                  {proof.name}: {proof.status}
                  {proof.summary ? ` — ${proof.summary}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
          {bindings.length > 0 ? (
            <ul className="text-small">
              {bindings.map((binding) => (
                <li key={binding.linkId}>
                  {binding.source?.permalink ? (
                    <a
                      href={binding.source.permalink}
                      className="font-mono underline underline-offset-4"
                    >
                      {binding.locator}
                    </a>
                  ) : (
                    <code>{binding.locator}</code>
                  )}{' '}
                  <span className="text-fg-muted">
                    {binding.role}
                    {binding.freshness === 'current'
                      ? ''
                      : `, ${binding.freshness}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {examples.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h4 className="text-fg-muted text-caption font-medium">
                Examples
              </h4>
              {examples.map((example) => (
                <ExampleFields key={example.id} example={example} />
              ))}
            </div>
          ) : null}
          {canAct ? (
            <RuleActions
              projectId={projectId}
              entityRef={entityRef}
              statement={statement}
            />
          ) : null}
        </article>
      </CardContent>
    </Card>
  )
}
