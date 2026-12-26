'use client'

import Link from 'next/link'
import { useId, useRef, useState, type FormEvent } from 'react'
import {
  createIssueIntakeFormSchema,
  type IssueIntakeForm,
  type IssueIntakeQuestion,
} from '@876/projects/contracts'

import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/design-system/overlays/alert-dialog'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type DraftQuestion = {
  key: string
  label: string
  kind: IssueIntakeQuestion['kind']
  required: boolean
  options: string
}

export function IssueIntakeManager({
  initial,
}: {
  initial: IssueIntakeForm[]
}) {
  const unsaved = useUnsavedChanges()
  const baseId = useId()
  const counter = useRef(0)
  const busy = useRef(false)
  const [forms, setForms] = useState(initial)
  const [questions, setQuestions] = useState<DraftQuestion[]>([])
  const [closing, setClosing] = useState<IssueIntakeForm | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  function addQuestion() {
    const key = 'q-' + ++counter.current
    setQuestions((current) => [
      ...current,
      { key, label: '', kind: 'text', required: false, options: '' },
    ])
  }

  function updateQuestion(key: string, patch: Partial<DraftQuestion>) {
    setQuestions((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row))
    )
  }

  async function save(
    method: 'POST' | 'PATCH',
    data?: object,
    formId?: string
  ) {
    if (busy.current) return false
    busy.current = true
    setPending(true)
    setError(null)
    setMessage(null)
    try {
      const endpoint =
        '/api/issue-intake' + (formId ? '/' + encodeURIComponent(formId) : '')
      const result = await request<IssueIntakeForm>(endpoint, {
        method,
        ...(data
          ? {
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(data),
            }
          : {}),
      })
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'No confirmation was returned. Try again.'
        )
        return false
      }
      const saved = result.data
      setForms((rows) =>
        method === 'POST'
          ? [saved, ...rows]
          : rows.map((row) => (row.id === saved.id ? saved : row))
      )
      setClosing(null)
      setMessage(
        method === 'POST'
          ? 'Intake form created.'
          : 'This form is closed to new submissions.'
      )
      return true
    } catch {
      setError('The form could not be saved. Try again.')
      return false
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  async function copy(formId: string) {
    try {
      await navigator.clipboard.writeText(
        new URL(`/intake/${encodeURIComponent(formId)}`, window.location.origin)
          .href
      )
      setMessage('Workspace form link copied.')
    } catch {
      setMessage('Open the form and copy its address to share it.')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const parsed = createIssueIntakeFormSchema.safeParse({
      name: data.get('name'),
      description: String(data.get('description') ?? '').trim() || undefined,
      questions: questions.map(({ key, label, kind, required, options }) => ({
        key,
        label,
        kind,
        required,
        ...(kind === 'select'
          ? {
              options: options
                .split('\n')
                .map((option) => option.trim())
                .filter(Boolean),
            }
          : {}),
      })),
    })
    if (!parsed.success) {
      setError(
        'Enter a form name, label all questions, and add at least two unique choices to selection questions.'
      )
      return
    }
    if (await save('POST', parsed.data)) {
      unsaved.markClean()
      form.reset()
      setQuestions([])
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {message ? (
        <p role="status" className="text-small text-good">
          {message}
        </p>
      ) : null}
      {error && !closing ? (
        <Callout tone="negative" role="alert" label="Form not saved">
          {error}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            New intake form
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            {...unsaved.formProps}
            aria-label="New intake form"
            className="flex flex-col gap-3"
            onSubmit={submit}
          >
            {unsaved.prompt}
            <label htmlFor={baseId + '-name'}>Form name</label>
            <Input
              id={baseId + '-name'}
              name="name"
              maxLength={100}
              required
              disabled={pending}
            />
            <label htmlFor={baseId + '-description'}>
              Description (optional)
            </label>
            <Textarea
              id={baseId + '-description'}
              name="description"
              maxLength={400}
              disabled={pending}
            />
            <p className="text-caption text-fg-muted">
              The form always asks for an issue title.
            </p>
            {questions.map((question, index) => {
              const id = baseId + '-' + question.key
              return (
                <fieldset
                  key={question.key}
                  className="border-line rounded-control flex flex-col gap-2 border p-3"
                >
                  <legend className="text-small px-1">
                    Question {index + 1}
                  </legend>
                  <label htmlFor={id + '-label'}>Question label</label>
                  <Input
                    id={id + '-label'}
                    value={question.label}
                    required
                    maxLength={90}
                    disabled={pending}
                    onChange={(event) =>
                      updateQuestion(question.key, {
                        label: event.currentTarget.value,
                      })
                    }
                  />
                  <label htmlFor={id + '-kind'}>Answer type</label>
                  <NativeSelect
                    id={id + '-kind'}
                    value={question.kind}
                    disabled={pending}
                    onChange={(event) => {
                      const value = event.currentTarget.value
                      if (
                        value === 'text' ||
                        value === 'textarea' ||
                        value === 'select'
                      )
                        updateQuestion(question.key, { kind: value })
                    }}
                  >
                    <option value="text">Short text</option>
                    <option value="textarea">Long text</option>
                    <option value="select">Choose one</option>
                  </NativeSelect>
                  {question.kind === 'select' ? (
                    <>
                      <label htmlFor={id + '-options'}>
                        Options, one per line
                      </label>
                      <Textarea
                        id={id + '-options'}
                        value={question.options}
                        maxLength={1400}
                        disabled={pending}
                        onChange={(event) =>
                          updateQuestion(question.key, {
                            options: event.currentTarget.value,
                          })
                        }
                      />
                    </>
                  ) : null}
                  <label className="flex gap-2">
                    <input
                      type="checkbox"
                      checked={question.required}
                      disabled={pending}
                      onChange={(event) =>
                        updateQuestion(question.key, {
                          required: event.currentTarget.checked,
                        })
                      }
                    />
                    Required
                  </label>
                  <div>
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        setQuestions((rows) =>
                          rows.filter((row) => row.key !== question.key)
                        )
                      }
                    >
                      Remove question
                    </Button>
                  </div>
                </fieldset>
              )
            })}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                type="button"
                disabled={pending || questions.length >= 12}
                onClick={addQuestion}
              >
                Add question
              </Button>
              <ActionButton type="submit" busy={pending}>
                Create intake form
              </ActionButton>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Workspace forms
          </CardTitle>
        </CardHeader>
        <CardContent>
          {forms.length ? (
            <ul className="divide-line divide-y">
              {forms.map((form) => (
                <li
                  key={form.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-medium">{form.name}</p>
                    <p className="text-caption text-fg-muted">
                      {form.closedAt ? 'Closed' : 'Open to workspace members'}
                    </p>
                  </div>
                  {!form.closedAt ? (
                    <div className="flex items-center gap-2">
                      <Link
                        className="text-info underline"
                        href={`/intake/${encodeURIComponent(form.id)}`}
                      >
                        Open form
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => {
                          setError(null)
                          setClosing(form)
                        }}
                      >
                        Close form
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => void copy(form.id)}
                      >
                        Copy link
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-fg-muted">No intake forms yet.</p>
          )}
        </CardContent>
      </Card>
      <AlertDialog
        open={closing !== null}
        onOpenChange={(open) => {
          if (!open && !busy.current) {
            setClosing(null)
            setError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close this form?</AlertDialogTitle>
            <AlertDialogDescription>
              New requests will stop. Existing Issues stay in Triage.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <Callout tone="negative" role="alert" label="Could not close form">
              {error}
            </Callout>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              loading={pending}
              onClick={() => {
                if (closing) void save('PATCH', undefined, closing.id)
              }}
            >
              Close intake form
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
