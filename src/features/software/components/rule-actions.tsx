'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { SoftwareStatement } from '@876/projects/contracts'
import { client } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'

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
          <ProjectsButton
            size="sm"
            disabled={busy}
            onClick={() => setMode('answer')}
          >
            Answer
          </ProjectsButton>
        ) : null}
        {statement.intent !== 'agreed' ? (
          <ProjectsButton
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              patch({
                ...base,
                intent: 'agreed',
                note: 'Agreed on the module page.',
              })
            }
          >
            Agree
          </ProjectsButton>
        ) : null}
        {statement.intent !== 'rejected' ? (
          <ProjectsButton
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              patch({
                ...base,
                intent: 'rejected',
                note: 'Rejected on the module page.',
              })
            }
          >
            Reject
          </ProjectsButton>
        ) : null}
        <ProjectsButton
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('wording')}
        >
          Change the wording
        </ProjectsButton>
        {!statement.facts.reviewed ? (
          <ProjectsButton
            size="sm"
            variant="outline"
            disabled={busy || !decided}
            onClick={() => patch({ ...base, reviewed: true })}
          >
            Mark reviewed
          </ProjectsButton>
        ) : null}
        <ProjectsButton
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('example')}
        >
          Add an example
        </ProjectsButton>
        <ProjectsButton
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setMode('problem')}
        >
          Report a problem
        </ProjectsButton>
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
          <ProjectsFieldLabel htmlFor={`wording-${statement.id}`}>
            New wording
          </ProjectsFieldLabel>
          <ProjectsTextarea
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
          <ProjectsFieldLabel htmlFor={`answer-${statement.id}`}>
            Your answer
          </ProjectsFieldLabel>
          <ProjectsTextarea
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
          <ProjectsFieldLabel htmlFor={`ex-title-${statement.id}`}>
            Name
          </ProjectsFieldLabel>
          <ProjectsInput
            id={`ex-title-${statement.id}`}
            value={example.title}
            onChange={(e) => setExample({ ...example, title: e.target.value })}
            maxLength={300}
            required
          />
          <ProjectsFieldLabel htmlFor={`ex-given-${statement.id}`}>
            Starting point
          </ProjectsFieldLabel>
          <ProjectsTextarea
            id={`ex-given-${statement.id}`}
            value={example.given}
            onChange={(e) => setExample({ ...example, given: e.target.value })}
            required
          />
          <ProjectsFieldLabel htmlFor={`ex-when-${statement.id}`}>
            Action
          </ProjectsFieldLabel>
          <ProjectsTextarea
            id={`ex-when-${statement.id}`}
            value={example.when}
            onChange={(e) => setExample({ ...example, when: e.target.value })}
            required
          />
          <ProjectsFieldLabel htmlFor={`ex-then-${statement.id}`}>
            Expected result
          </ProjectsFieldLabel>
          <ProjectsTextarea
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
          <ProjectsFieldLabel htmlFor={`pb-title-${statement.id}`}>
            What is wrong
          </ProjectsFieldLabel>
          <ProjectsInput
            id={`pb-title-${statement.id}`}
            value={problem.title}
            onChange={(e) => setProblem({ ...problem, title: e.target.value })}
            maxLength={300}
            required
          />
          <ProjectsFieldLabel htmlFor={`pb-desc-${statement.id}`}>
            What you saw
          </ProjectsFieldLabel>
          <ProjectsTextarea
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
      <ProjectsButton type="submit" size="sm" disabled={busy || disabled}>
        {submit}
      </ProjectsButton>
      <ProjectsButton type="button" size="sm" variant="ghost" onClick={cancel}>
        Cancel
      </ProjectsButton>
    </div>
  )
}
