'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SoftwareStatement } from '@876/projects/contracts'
import { client } from '@/lib/client'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import { Input } from '@/design-system/forms/input'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Mode = 'wording' | 'answer' | 'example' | 'problem' | null

/**
 * The owner's actions on one rule, each one tap from the rule. Only people with
 * the permission see them; the server still decides who may agree, reject or
 * mark a rule reviewed.
 */
export function RuleActions({
  projectId,
  entityRef,
  statement,
}: {
  projectId: string
  entityRef: string
  statement: SoftwareStatement
}) {
  const unsaved2 = useUnsavedChanges()
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [mode, setMode] = useState<Mode>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wording, setWording] = useState(statement.statement)
  const [answer, setAnswer] = useState(statement.recommendedAnswer ?? '')
  const [example, setExample] = useState({
    title: '',
    given: '',
    when: '',
    then: '',
  })
  const [problem, setProblem] = useState({ title: '', description: '' })

  const idle =
    statement.intent === 'proposed' || statement.intent === 'undecided'
  const decided =
    statement.intent === 'agreed' || statement.intent === 'rejected'

  async function run(
    action: () => Promise<{ error?: { message: string } | null }>,
    done?: () => void
  ) {
    setBusy(true)
    setError(null)
    const result = await action()
    setBusy(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    setMode(null)
    done?.()
    unsaved2.markClean()
    unsaved.markClean()
    router.refresh()
  }

  const patch = (
    input: Parameters<typeof client.software.updateStatement>[2]
  ) =>
    run(() => client.software.updateStatement(projectId, statement.id, input))
  const base = { expectedRevision: statement.revision }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={`Actions for ${statement.title}`}
      >
        {statement.question && idle ? (
          <Button size="sm" disabled={busy} onClick={() => setMode('answer')}>
            Answer
          </Button>
        ) : null}
        {statement.intent !== 'agreed' ? (
          <ActionButton
            size="sm"
            variant="secondary"
            busy={busy}
            onClick={() =>
              patch({
                ...base,
                intent: 'agreed',
                note: 'Agreed on the module page.',
              })
            }
          >
            Agree
          </ActionButton>
        ) : null}
        {statement.intent !== 'rejected' ? (
          <ActionButton
            size="sm"
            variant="secondary"
            busy={busy}
            onClick={() =>
              patch({
                ...base,
                intent: 'rejected',
                note: 'Rejected on the module page.',
              })
            }
          >
            Reject
          </ActionButton>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('wording')}
        >
          Change the wording
        </Button>
        {!statement.facts.reviewed ? (
          <ActionButton
            size="sm"
            variant="outline"
            busy={busy}
            disabled={!decided}
            onClick={() => patch({ ...base, reviewed: true })}
          >
            Mark reviewed
          </ActionButton>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('example')}
        >
          Add an example
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('problem')}
        >
          Report a problem
        </Button>
      </div>

      {mode === 'wording' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void patch({
              ...base,
              statement: wording.trim(),
              note: 'Wording changed on the module page.',
            })
          }}
        >
          <Label htmlFor={`wording-${statement.id}`}>New wording</Label>
          <Textarea
            id={`wording-${statement.id}`}
            value={wording}
            onChange={(e) => setWording(e.target.value)}
            maxLength={8000}
            required
          />
          <FormButtons
            busy={busy}
            disabled={!wording.trim() || wording.trim() === statement.statement}
            submit="Save wording"
            cancel={() => setMode(null)}
          />
        </form>
      ) : null}

      {mode === 'answer' ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void patch({
              ...base,
              statement: answer.trim(),
              intent: 'agreed',
              question: null,
              recommendedAnswer: null,
              note: `Answered: ${statement.question ?? ''}`.slice(0, 500),
            })
          }}
        >
          <p className="text-small">{statement.question}</p>
          <Label htmlFor={`answer-${statement.id}`}>Your answer</Label>
          <Textarea
            id={`answer-${statement.id}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            maxLength={8000}
            required
          />
          <FormButtons
            busy={busy}
            disabled={!answer.trim()}
            submit="Save answer"
            cancel={() => setMode(null)}
          />
        </form>
      ) : null}

      {mode === 'example' ? (
        <form
          {...unsaved.formProps}
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void run(
              () =>
                client.software.createExample(projectId, {
                  entity: entityRef,
                  statement: statement.id,
                  title: example.title.trim(),
                  given: example.given.trim(),
                  when: example.when.trim(),
                  then: example.then.trim(),
                }),
              () => setExample({ title: '', given: '', when: '', then: '' })
            )
          }}
        >
          {unsaved.prompt}
          <Label htmlFor={`ex-title-${statement.id}`}>Name</Label>
          <Input
            id={`ex-title-${statement.id}`}
            value={example.title}
            onChange={(e) => setExample({ ...example, title: e.target.value })}
            maxLength={300}
            required
          />
          <Label htmlFor={`ex-given-${statement.id}`}>Starting point</Label>
          <Textarea
            id={`ex-given-${statement.id}`}
            value={example.given}
            onChange={(e) => setExample({ ...example, given: e.target.value })}
            required
          />
          <Label htmlFor={`ex-when-${statement.id}`}>Action</Label>
          <Textarea
            id={`ex-when-${statement.id}`}
            value={example.when}
            onChange={(e) => setExample({ ...example, when: e.target.value })}
            required
          />
          <Label htmlFor={`ex-then-${statement.id}`}>Expected result</Label>
          <Textarea
            id={`ex-then-${statement.id}`}
            value={example.then}
            onChange={(e) => setExample({ ...example, then: e.target.value })}
            required
          />
          <FormButtons
            busy={busy}
            disabled={
              !example.title.trim() ||
              !example.given.trim() ||
              !example.when.trim() ||
              !example.then.trim()
            }
            submit="Add example"
            cancel={() => setMode(null)}
          />
        </form>
      ) : null}

      {mode === 'problem' ? (
        <form
          {...unsaved2.formProps}
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void run(() =>
              client.software.reportProblem(projectId, statement.id, {
                title: problem.title.trim(),
                description: problem.description.trim(),
                expectedRevision: statement.revision,
              })
            )
          }}
        >
          {unsaved2.prompt}
          <Label htmlFor={`pb-title-${statement.id}`}>What is wrong</Label>
          <Input
            id={`pb-title-${statement.id}`}
            value={problem.title}
            onChange={(e) => setProblem({ ...problem, title: e.target.value })}
            maxLength={300}
            required
          />
          <Label htmlFor={`pb-desc-${statement.id}`}>What you saw</Label>
          <Textarea
            id={`pb-desc-${statement.id}`}
            value={problem.description}
            onChange={(e) =>
              setProblem({ ...problem, description: e.target.value })
            }
          />
          <FormButtons
            busy={busy}
            disabled={!problem.title.trim()}
            submit="Report problem"
            cancel={() => setMode(null)}
          />
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-bad text-small">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function FormButtons({
  busy,
  disabled,
  submit,
  cancel,
}: {
  busy: boolean
  disabled: boolean
  submit: string
  cancel: () => void
}) {
  return (
    <div className="flex gap-2">
      <ActionButton type="submit" size="sm" busy={busy} disabled={disabled}>
        {submit}
      </ActionButton>
      <Button type="button" size="sm" variant="ghost" onClick={cancel}>
        Cancel
      </Button>
    </div>
  )
}
