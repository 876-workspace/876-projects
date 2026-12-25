'use client'

import Link from 'next/link'
import { useId, useRef, useState, type FormEvent } from 'react'
import type {
  IssueIntakeForm as Form,
  IssueIntakeReceipt,
} from '@876/projects/contracts'

import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function IssueIntakeForm({ form }: { form: Form }) {
  const unsaved = useUnsavedChanges()
  const id = useId()
  const busy = useRef(false)
  const lastAttempt = useRef<{ key: string; requestId: string } | null>(null)
  const [pending, setPending] = useState(false)
  const [receipt, setReceipt] = useState<IssueIntakeReceipt | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || receipt) return
    const data = new FormData(event.currentTarget)
    const title = String(data.get('title') ?? '').trim()
    const answers = Object.fromEntries(
      form.questions.map((question) => [
        question.key,
        String(data.get(`answer:${question.key}`) ?? '').trim(),
      ])
    )
    const key = JSON.stringify([title, answers])
    busy.current = true
    setPending(true)
    setError(null)
    try {
      if (lastAttempt.current?.key !== key)
        lastAttempt.current = { key, requestId: crypto.randomUUID() }
      const result = await request<IssueIntakeReceipt>(
        `/api/issue-intake/${encodeURIComponent(form.id)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            requestId: lastAttempt.current!.requestId,
            title,
            answers,
          }),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ??
            'We could not confirm submission. Retry with the same answers.'
        )
        return
      }
      unsaved.markClean()
      setReceipt(result.data)
    } catch {
      setError('We could not confirm submission. Retry with the same answers.')
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  if (receipt)
    return (
      <Callout tone="positive" role="status" label="Sent to Triage">
        <Link
          className="text-info underline"
          href={`/issues/${encodeURIComponent(receipt.identifier)}`}
        >
          View {receipt.identifier}
        </Link>
      </Callout>
    )
  return (
    <Card className="max-w-2xl">
      <CardContent>
        <form
          {...unsaved.formProps}
          aria-label={form.name}
          className="flex flex-col gap-3"
          onSubmit={submit}
        >
          {unsaved.prompt}
          {error ? (
            <Callout tone="negative" role="alert" label="Request not sent">
              {error}
            </Callout>
          ) : null}
          <label htmlFor={id + '-title'}>Issue title</label>
          <Input
            id={id + '-title'}
            name="title"
            required
            maxLength={300}
            disabled={pending}
          />
          {form.questions.map((question) => {
            const key = id + '-answer-' + question.key
            const props = {
              id: key,
              name: `answer:${question.key}`,
              required: question.required,
              disabled: pending,
            }
            return (
              <div className="flex flex-col gap-1" key={question.key}>
                <label htmlFor={key}>
                  {question.label}
                  {question.required ? ' (required)' : ''}
                </label>
                {question.kind === 'textarea' ? (
                  <Textarea {...props} maxLength={2000} />
                ) : question.kind === 'select' ? (
                  <NativeSelect {...props} defaultValue="">
                    <option value="">Choose an option</option>
                    {question.options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </NativeSelect>
                ) : (
                  <Input {...props} maxLength={240} />
                )}
              </div>
            )
          })}
          <div>
            <ActionButton busy={pending} type="submit">
              Send to Triage
            </ActionButton>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
