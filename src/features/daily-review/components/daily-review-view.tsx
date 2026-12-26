'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type {
  DailyReview,
  DailyReviewChange,
  DailyReviewQuestion,
  DailyReviewUnreadKind,
} from '@876/projects/contracts'
import { Badge } from '@/design-system/primitives/badge'
import { client } from '@/lib/client'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import { Card, CardContent } from '@/design-system/data/card'

type StatusTone = 'positive' | 'negative' | 'warning' | 'neutral' | 'info'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function isSafeHttpUrl(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim())
}

function shiftUtcDate(date: string, deltaDays: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const ms = Date.UTC(y!, m! - 1, d!) + deltaDays * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

function reviewHref(
  basePath: string,
  date: string,
  projectFilter: string | null
): string {
  const params = new URLSearchParams({ date })
  if (projectFilter) params.set('project', projectFilter)
  return `${basePath}?${params.toString()}`
}

function riskLabel(risk: DailyReviewChange['risk']): [string, StatusTone] {
  switch (risk) {
    case 'critical':
      return ['Critical risk', 'negative']
    case 'high':
      return ['High risk', 'warning']
    case 'medium':
      return ['Medium risk', 'info']
    case 'low':
      return ['Low risk', 'neutral']
  }
}

function testStatusWords(
  status: DailyReviewChange['testsPassing']
): [string, StatusTone] {
  switch (status) {
    case 'passed':
      return ['Tests passing', 'positive']
    case 'failed':
      return ['Tests failing', 'negative']
    case 'untested':
      return ['No passing test', 'neutral']
  }
}

function categoryLabel(category: DailyReviewChange['category']): string {
  switch (category) {
    case 'added':
      return 'Added'
    case 'changed':
      return 'Changed'
    case 'fixed':
      return 'Fixed'
    case 'removed':
      return 'Removed'
  }
}

function linkKindLabel(
  kind: DailyReview['worthReading'][number]['kind']
): string {
  switch (kind) {
    case 'decision':
      return 'Decision'
    case 'change-tour':
      return 'Change tour'
    case 'doc-page':
      return 'Docs'
    case 'module':
      return 'Module'
  }
}

function ChangeRow({
  change,
  canMaintain,
}: {
  change: DailyReviewChange
  canMaintain: boolean
}) {
  const router = useRouter()
  const [reviewed, setReviewed] = useState(change.reviewed)
  const [surprised, setSurprised] = useState(change.surprised)
  const [filedIssue, setFiledIssue] = useState<{
    id: string
    identifier: string
  } | null>(null)
  const [showSurpriseForm, setShowSurpriseForm] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [riskText, riskTone] = riskLabel(change.risk)
  const [testText, testTone] = testStatusWords(change.testsPassing)

  async function handleMarkReviewed() {
    setBusy(true)
    setError(null)
    const res = await client.dailyReview.markChangeReviewed(
      change.projectId,
      change.id,
      true
    )
    setBusy(false)
    if (res.error) {
      setError(res.error.message)
      return
    }
    setReviewed(true)
    router.refresh()
  }

  async function handleSurprise(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const res = await client.dailyReview.markChangeSurprised(
      change.projectId,
      change.id,
      note.trim() ? { note: note.trim() } : {}
    )
    setBusy(false)
    if (res.error || !res.data) {
      setError(res.error?.message ?? 'Could not report unexpected change.')
      return
    }
    setSurprised(true)
    setReviewed(true)
    setFiledIssue({
      id: res.data.issue.id,
      identifier: res.data.issue.identifier,
    })
    setShowSurpriseForm(false)
    setNote('')
    router.refresh()
  }

  return (
    <li className="border-line rounded-control border p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-caption flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-fg font-medium">
              {categoryLabel(change.category)}
            </span>
            <Badge variant="dot" tone={riskTone}>
              {riskText}
            </Badge>
            <Badge variant="dot" tone={testTone}>
              {testText}
            </Badge>
            <Badge variant="dot" tone={reviewed ? 'positive' : 'warning'}>
              {reviewed ? 'Reviewed by a person' : 'Not reviewed yet'}
            </Badge>
            {change.unexpected ? (
              <Badge variant="dot" tone="warning">
                Not in plan
              </Badge>
            ) : null}
            {surprised ? (
              <Badge variant="dot" tone="negative">
                Flagged as surprising
              </Badge>
            ) : null}
          </div>
          <p className="text-fg text-small font-medium">{change.summary}</p>
          {change.before || change.after ? (
            <dl className="text-small mt-1 grid gap-1 sm:grid-cols-[4.5rem_1fr]">
              {change.before ? (
                <>
                  <dt className="text-fg-muted">Before</dt>
                  <dd className="text-fg-muted">{change.before}</dd>
                </>
              ) : null}
              {change.after ? (
                <>
                  <dt className="text-fg-muted">After</dt>
                  <dd className="text-fg">{change.after}</dd>
                </>
              ) : null}
            </dl>
          ) : null}
          <div className="text-caption text-fg-muted flex flex-wrap gap-x-3 gap-y-1 pt-1">
            {change.changeTourHref ? (
              <Link className={linkClass} href={change.changeTourHref}>
                Change tour
                {change.issueIdentifier ? ` (${change.issueIdentifier})` : ''}
              </Link>
            ) : null}
            {change.pullRequest ? (
              isSafeHttpUrl(change.pullRequest) ? (
                <a
                  className={linkClass}
                  href={change.pullRequest.trim()}
                  rel="noreferrer"
                  target="_blank"
                >
                  Pull request
                </a>
              ) : (
                <span>Pull request {change.pullRequest}</span>
              )
            ) : null}
            {filedIssue ? (
              <Link
                className={linkClass}
                href={`/issues/${encodeURIComponent(filedIssue.identifier)}`}
              >
                Filed {filedIssue.identifier}
              </Link>
            ) : null}
          </div>
        </div>
        {canMaintain ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            {!reviewed ? (
              <ActionButton
                size="sm"
                variant="secondary"
                busy={busy}
                onClick={() => void handleMarkReviewed()}
              >
                Mark reviewed
              </ActionButton>
            ) : null}
            {!surprised ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setShowSurpriseForm((open) => !open)}
              >
                This surprised me
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {showSurpriseForm ? (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(event) => void handleSurprise(event)}
        >
          <Label htmlFor={`surprise-note-${change.id}`}>
            Why was this unexpected? (optional)
          </Label>
          <Textarea
            id={`surprise-note-${change.id}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={4000}
          />
          <div className="flex flex-wrap gap-2">
            <ActionButton type="submit" size="sm" busy={busy}>
              File issue and mark undecided
            </ActionButton>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setShowSurpriseForm(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-bad text-caption mt-2">
          {error}
        </p>
      ) : null}
    </li>
  )
}

function QuestionCard({
  question,
  date,
  canMaintain,
}: {
  question: DailyReviewQuestion
  date: string
  canMaintain: boolean
}) {
  const router = useRouter()
  const [answering, setAnswering] = useState(false)
  const [answerText, setAnswerText] = useState(question.recommendedAnswer)
  const [resolvedLabel, setResolvedLabel] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [riskText, riskTone] = riskLabel(question.risk)

  async function submitAnswer(text: string, note: string) {
    setBusy(true)
    setError(null)
    const res = await client.software.updateStatement(
      question.projectId,
      question.statementId,
      {
        expectedRevision: question.revision,
        statement: text.trim(),
        intent: 'agreed',
        question: null,
        recommendedAnswer: null,
        reviewed: true,
        note,
      }
    )
    setBusy(false)
    if (res.error) {
      setError(res.error.message)
      return
    }
    setAnswering(false)
    setResolvedLabel('Agreed')
    router.refresh()
  }

  async function handleLater() {
    setBusy(true)
    setError(null)
    const res = await client.dailyReview.deferQuestion(
      question.statementId,
      date
    )
    setBusy(false)
    if (res.error) {
      setError(res.error.message)
      return
    }
    setResolvedLabel('Moved to waiting')
    router.refresh()
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <div className="text-caption flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link className={linkClass} href={question.moduleHref}>
              {question.entityName}
            </Link>
            <span className="text-fg-muted">· {question.projectName}</span>
          </div>
          <Badge variant="dot" tone={riskTone}>
            {riskText}
          </Badge>
        </div>
        <p className="text-fg text-small font-medium">{question.question}</p>
        <div className="border-line rounded-control text-small border p-2.5">
          <p className="text-fg-muted text-caption font-medium">
            Recommended answer
          </p>
          <p className="text-fg mt-0.5">{question.recommendedAnswer}</p>
        </div>
        {resolvedLabel ? (
          <p role="status" className="text-fg-muted text-caption">
            {resolvedLabel}
          </p>
        ) : canMaintain ? (
          <div
            className="flex flex-wrap gap-2 pt-1"
            role="group"
            aria-label={`Actions for ${question.title}`}
          >
            <ActionButton
              size="sm"
              busy={busy}
              onClick={() =>
                void submitAnswer(
                  question.recommendedAnswer,
                  'Accepted recommended answer in daily review.'
                )
              }
            >
              Use recommendation
            </ActionButton>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setAnswering((open) => !open)}
            >
              Answer
            </Button>
            <ActionButton
              size="sm"
              variant="ghost"
              busy={busy}
              onClick={() => void handleLater()}
            >
              Later
            </ActionButton>
          </div>
        ) : null}

        {answering ? (
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void submitAnswer(answerText, 'Answered in daily review.')
            }}
          >
            <Label htmlFor={`daily-answer-${question.statementId}`}>
              Your answer
            </Label>
            <Textarea
              id={`daily-answer-${question.statementId}`}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              maxLength={8000}
              required
            />
            <div className="flex flex-wrap gap-2">
              <ActionButton
                type="submit"
                size="sm"
                busy={busy}
                disabled={!answerText.trim()}
              >
                Save answer
              </ActionButton>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setAnswering(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {error ? (
          <p role="alert" className="text-bad text-caption">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

function UnreadPageKindsLine({
  windowDays,
  kinds,
  canMaintain,
}: {
  windowDays: number
  kinds: readonly DailyReviewUnreadKind[]
  canMaintain: boolean
}) {
  const router = useRouter()
  const [stoppedMap, setStoppedMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      kinds.map((entry) => [`${entry.projectId}:${entry.kind}`, entry.stopped])
    )
  )
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (kinds.length === 0) return null

  async function handleStop(entry: DailyReviewUnreadKind) {
    const key = `${entry.projectId}:${entry.kind}`
    setBusyKey(key)
    setError(null)
    const res = await client.dailyReview.stopGeneratingPageKind(
      entry.projectId,
      entry.kind,
      true
    )
    setBusyKey(null)
    if (res.error) {
      setError(res.error.message)
      return
    }
    setStoppedMap((prev) => ({ ...prev, [key]: true }))
    router.refresh()
  }

  return (
    <section
      aria-labelledby="daily-review-unread-heading"
      className="border-line border-t pt-4"
    >
      <div className="flex flex-col gap-2">
        <h2
          id="daily-review-unread-heading"
          className="text-fg-muted text-caption font-medium"
        >
          Unopened page kinds in the last {windowDays} days
        </h2>
        <ul className="flex flex-wrap items-center gap-3">
          {kinds.map((entry) => {
            const key = `${entry.projectId}:${entry.kind}`
            const stopped = stoppedMap[key] ?? entry.stopped
            return (
              <li
                key={key}
                className="border-line rounded-control text-small flex flex-wrap items-center gap-2 border px-2.5 py-1.5"
              >
                <span className="text-fg font-medium">{entry.kind}</span>
                <span className="text-fg-muted text-caption">
                  {entry.projectKey} · {entry.pageCount}{' '}
                  {entry.pageCount === 1 ? 'page' : 'pages'}
                </span>
                {stopped ? (
                  <Badge variant="dot" tone="neutral">
                    Generation stopped
                  </Badge>
                ) : canMaintain ? (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyKey === key}
                    onClick={() => void handleStop(entry)}
                  >
                    Stop generating
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
        {error ? (
          <p role="alert" className="text-bad text-caption">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  )
}

/**
 * Five-minute Daily Review screen (Brief 08 Items 3, 4, 5):
 * Changed (grouped by module), Needs you (<=5), Differs from what was agreed,
 * Worth reading (<=3), Waiting (count only), and monthly unread page kinds.
 */
export function DailyReviewView({
  review,
  canMaintain,
  basePath = '/review/daily',
  projectFilter = null,
}: {
  review: DailyReview
  canMaintain: boolean
  basePath?: string
  projectFilter?: string | null
}) {
  const prevDate = shiftUtcDate(review.date, -1)
  const nextDate = shiftUtcDate(review.date, 1)

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <nav
        aria-label="Review day"
        className="border-line text-small flex flex-wrap items-center justify-between gap-2 border-b pb-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <Link
            className={linkClass}
            href={reviewHref(basePath, prevDate, projectFilter)}
          >
            Previous day
          </Link>
          <span className="text-fg font-medium" data-slot="daily-review-date">
            {review.date}
          </span>
          <Link
            className={linkClass}
            href={reviewHref(basePath, nextDate, projectFilter)}
          >
            Next day
          </Link>
        </div>
        {review.project ? (
          <span className="text-fg-muted text-caption">
            {review.project.name}
          </span>
        ) : null}
      </nav>

      {review.mergedCloseout?.available === false ? (
        <p className="text-fg-muted text-small">
          Merge closeout evidence could not be loaded.
        </p>
      ) : null}
      {review.mergedCloseout?.items.length ? (
        <section
          aria-labelledby="daily-review-merge-closeout"
          className="space-y-3"
        >
          <h2
            id="daily-review-merge-closeout"
            className="text-fg text-base font-semibold"
          >
            Merged work with open Issues
          </h2>
          <p className="text-fg-muted text-small">
            A closing PR merged to the repository’s default branch in the 30
            days ending on this review date. These Issues are still open today.
            A merge alone does not complete them.
          </p>
          <ul className="space-y-2">
            {review.mergedCloseout.items.map((issue) => (
              <li
                key={issue.issueId}
                className="flex flex-wrap items-baseline gap-x-2"
              >
                <Link
                  className={linkClass}
                  href={`/issues/${encodeURIComponent(issue.identifier)}`}
                >
                  {issue.identifier} {issue.title}
                </Link>
                <span className="text-fg-muted text-caption">
                  PR #{issue.number}
                  {issue.hasOpenRun ? ' · Run still open' : ''}
                </span>
              </li>
            ))}
          </ul>
          {review.mergedCloseout.more ? (
            <p className="text-fg-muted text-small">
              Showing the 15 latest matches. Filter by project to narrow the
              list.
            </p>
          ) : null}
        </section>
      ) : null}

      {review.empty ? (
        <Card>
          <CardContent>
            <p
              data-slot="daily-review-empty"
              className="text-fg-muted text-small py-6 text-center"
            >
              {review.emptyMessage ?? 'Nothing changed'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <section
            aria-labelledby="daily-review-changed-heading"
            className="space-y-3"
          >
            <h2
              id="daily-review-changed-heading"
              className="text-fg text-base font-semibold"
            >
              Changed
            </h2>
            {review.changed.length === 0 ? (
              <p className="text-fg-muted text-small">Nothing changed</p>
            ) : (
              <div className="flex flex-col gap-4">
                {review.changed.map((group) => (
                  <Card key={group.groupKey}>
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-fg text-small font-semibold">
                          {group.moduleHref ? (
                            <Link className={linkClass} href={group.moduleHref}>
                              {group.moduleName}
                            </Link>
                          ) : (
                            group.moduleName
                          )}
                        </h3>
                        <span className="text-fg-muted text-caption">
                          {group.projectName}
                        </span>
                      </div>
                      <ul className="flex flex-col gap-2">
                        {group.changes.map((change) => (
                          <ChangeRow
                            key={change.id}
                            change={change}
                            canMaintain={canMaintain}
                          />
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {review.needsYou.length > 0 ? (
            <section
              aria-labelledby="daily-review-needs-heading"
              className="space-y-3"
            >
              <h2
                id="daily-review-needs-heading"
                className="text-fg text-base font-semibold"
              >
                Needs you
              </h2>
              <div className="flex flex-col gap-3">
                {review.needsYou.map((question) => (
                  <QuestionCard
                    key={question.statementId}
                    question={question}
                    date={review.date}
                    canMaintain={canMaintain}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {review.differs.length > 0 ? (
            <section
              aria-labelledby="daily-review-differs-heading"
              className="space-y-3"
            >
              <h2
                id="daily-review-differs-heading"
                className="text-fg text-base font-semibold"
              >
                Differs from what was agreed
              </h2>
              <div className="flex flex-col gap-3">
                {review.differs.map((item) => {
                  const [riskText, riskTone] = riskLabel(item.risk)
                  return (
                    <Card key={item.statementId}>
                      <CardContent className="space-y-2">
                        <div className="text-caption flex flex-wrap items-center justify-between gap-2">
                          <Link className={linkClass} href={item.moduleHref}>
                            {item.entityName}: {item.title}
                          </Link>
                          <Badge variant="dot" tone={riskTone}>
                            {riskText}
                          </Badge>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="border-line rounded-control text-small border p-2.5">
                            <p className="text-fg-muted text-caption font-medium">
                              What was agreed
                            </p>
                            <p className="text-fg mt-0.5">{item.agreedText}</p>
                          </div>
                          <div className="border-bad/40 rounded-control text-small border p-2.5">
                            <p className="text-fg-muted text-caption font-medium">
                              What the code does
                            </p>
                            <p className="text-fg mt-0.5">
                              {item.observedText ?? 'Differs from agreed text.'}
                            </p>
                          </div>
                        </div>
                        {item.issueIdentifier ? (
                          <p className="text-caption">
                            <Link
                              className={linkClass}
                              href={`/issues/${encodeURIComponent(item.issueIdentifier)}`}
                            >
                              {item.issueIdentifier}
                            </Link>
                          </p>
                        ) : null}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            </section>
          ) : null}

          {review.worthReading.length > 0 ? (
            <section
              aria-labelledby="daily-review-worth-heading"
              className="space-y-2"
            >
              <h2
                id="daily-review-worth-heading"
                className="text-fg text-base font-semibold"
              >
                Worth reading
              </h2>
              <ul className="divide-line border-line rounded-control divide-y border">
                {review.worthReading.map((item) => (
                  <li
                    key={item.href}
                    className="text-small flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <Link className={linkClass} href={item.href}>
                      {item.title}
                    </Link>
                    <span className="text-fg-muted text-caption">
                      {linkKindLabel(item.kind)} · {item.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section
            aria-labelledby="daily-review-waiting-heading"
            className="border-line flex flex-wrap items-baseline justify-between gap-2 border-t pt-3"
          >
            <h2
              id="daily-review-waiting-heading"
              className="text-fg text-small font-medium"
            >
              Waiting
            </h2>
            <p
              data-slot="daily-review-waiting-count"
              className="text-fg-muted text-small"
            >
              {review.waiting.total}{' '}
              {review.waiting.total === 1 ? 'item waiting' : 'items waiting'}
            </p>
          </section>
        </>
      )}

      <UnreadPageKindsLine
        windowDays={review.unreadPageKinds.windowDays}
        kinds={review.unreadPageKinds.kinds}
        canMaintain={canMaintain}
      />
    </div>
  )
}
