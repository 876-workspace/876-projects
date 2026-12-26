'use client'

import { planKindSchema, type Plan } from '@876/projects/contracts'
import { exportMarkdown } from '@876/projects/richdoc'
import type { RichDocFieldValue } from '@/features/richdoc/field'
import { richDocFieldIsEmpty } from '@/features/richdoc/field'
import { parseStoredRichDoc } from '@/features/richdoc/format'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { plansClient } from '@/lib/client/plans'
import type { MentionMember } from '@/types/collaboration'

import type { DraftScope } from '../drafts.js'
import {
  ConflictPanel,
  conflictDetailsOf,
  type ConflictServerState,
} from './conflict-panel.js'
import { DraftBanner } from './draft-banner.js'
import type { DiffableBody } from './revision-diff.js'
import { RichDocFieldHost } from './richdoc-field.js'
import { useDraft } from './use-draft.js'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function initialValue(plan?: Plan): RichDocFieldValue {
  if (!plan) return { contentFormat: 'markdown', body: '' }
  if (plan.page.contentFormat === 'richdoc') {
    const richdoc = parseStoredRichDoc(plan.page.content)
    if (richdoc) return { contentFormat: 'richdoc', content: richdoc }
  }
  return { contentFormat: 'markdown', body: plan.page.body }
}

function toDiffable(value: RichDocFieldValue, markdown: string): DiffableBody {
  if (value.contentFormat === 'markdown')
    return { contentFormat: 'markdown', body: value.body }
  return {
    contentFormat: 'richdoc',
    body: markdown,
    content: value.content,
  }
}

function planBody(plan: Plan): DiffableBody {
  const rich =
    plan.page.contentFormat === 'richdoc'
      ? parseStoredRichDoc(plan.page.content)
      : null
  if (rich)
    return { contentFormat: 'richdoc', body: plan.page.body, content: rich }
  return { contentFormat: 'markdown', body: plan.page.body }
}

export function PlanForm({
  projectId,
  plan,
  members,
  draftScope,
}: {
  projectId: string
  plan?: Plan
  members?: readonly MentionMember[]
  draftScope?: DraftScope | null
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [title, setTitle] = useState(plan?.title ?? '')
  const [summary, setSummary] = useState<string>(plan?.summary ?? '')
  const [initial, setInitial] = useState<RichDocFieldValue>(() =>
    initialValue(plan)
  )
  const [markdownProjection, setMarkdownProjection] = useState(
    plan?.page.body ?? ''
  )
  const [fieldValue, setFieldValue] = useState<RichDocFieldValue>(initial)
  const [fieldEpoch, setFieldEpoch] = useState(0)
  const [token, setToken] = useState<string | null>(
    plan?.page.currentRevisionId ?? null
  )
  const [conflict, setConflict] = useState<{
    expectedRevisionId: string | null
    server: ConflictServerState | null
    loading: boolean
  } | null>(null)
  const initialTitle = plan?.title ?? ''
  const initialSummary = plan?.summary ?? ''

  const drafts = useDraft({
    scope: draftScope ?? null,
    baseRevisionId: token,
    title,
    summary: summary || null,
    value: fieldValue,
    initialTitle,
    initialSummary: initialSummary || null,
    initialValue: initial,
  })

  function applyLoaded(
    nextTitle: string,
    nextSummary: string,
    nextValue: RichDocFieldValue,
    nextMarkdown: string
  ) {
    setTitle(nextTitle)
    setSummary(nextSummary)
    setInitial(nextValue)
    setMarkdownProjection(nextMarkdown)
    setFieldValue(nextValue)
    setFieldEpoch((epoch) => epoch + 1)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    setNotice(null)
    if (richDocFieldIsEmpty(fieldValue)) {
      setPending(false)
      setError({
        code: 'projects/plan-body-required',
        message: 'Enter plan content before saving.',
      })
      return
    }
    const body =
      fieldValue.contentFormat === 'markdown'
        ? { body: fieldValue.body }
        : { contentFormat: 'richdoc' as const, content: fieldValue.content }
    const input = {
      title: title.trim(),
      ...body,
      summary: summary || null,
      kind: planKindSchema.exclude(['implementation']).parse(data.get('kind')),
      ...(token ? { expectedRevisionId: token } : {}),
    }
    const result = plan
      ? await plansClient.update(projectId, plan.id, input)
      : await plansClient.create(projectId, input)
    setPending(false)
    if (result.error || !result.data) {
      // Final-keypress flush: the failed save's exact state is kept.
      drafts.flush()
      const conflictDetails = conflictDetailsOf(result.error ?? null)
      if (plan && conflictDetails) {
        setConflict({
          expectedRevisionId: conflictDetails.expectedRevisionId,
          server: null,
          loading: true,
        })
        const fresh = await plansClient.retrieve(projectId, plan.id)
        if (fresh.error || !fresh.data) {
          setError(
            fresh.error ?? {
              code: 'projects/plan-reload-failed',
              message: 'The latest revision could not be loaded.',
            }
          )
          setConflict((current) =>
            current ? { ...current, loading: false } : current
          )
          return
        }
        setConflict({
          expectedRevisionId: conflictDetails.expectedRevisionId,
          server: {
            title: fresh.data.title,
            summary: fresh.data.summary,
            body: planBody(fresh.data),
            currentRevisionId: fresh.data.page.currentRevisionId ?? '',
          },
          loading: false,
        })
        return
      }
      setError(
        result.error ?? {
          code: 'projects/plan-save-failed',
          message: 'The Plan could not be saved.',
        }
      )
      return
    }
    drafts.clear()
    if (result.data.page?.currentRevisionId)
      setToken(result.data.page.currentRevisionId)
    unsaved.markClean()
    router.push(
      `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(result.data.id)}`
    )
    router.refresh()
  }

  function restoreDraft() {
    const restored = drafts.restore()
    if (!restored) {
      setError({
        code: 'projects/draft-unusable',
        message: 'That draft could not be restored.',
      })
      return
    }
    applyLoaded(
      restored.title,
      restored.summary ?? '',
      restored.value,
      restored.value.contentFormat === 'markdown'
        ? restored.value.body
        : exportMarkdown(restored.value.content).markdown
    )
  }

  function reloadServer() {
    if (!conflict?.server || !plan) return
    const server = conflict.server
    const rich =
      server.body.contentFormat === 'richdoc'
        ? parseStoredRichDoc(server.body.content)
        : null
    const nextValue: RichDocFieldValue = rich
      ? { contentFormat: 'richdoc', content: rich }
      : { contentFormat: 'markdown', body: server.body.body }
    drafts.acceptRemote({
      title: server.title,
      summary: server.summary,
      value: nextValue,
    })
    applyLoaded(server.title, server.summary ?? '', nextValue, server.body.body)
    setToken(server.currentRevisionId || null)
    setConflict(null)
    setNotice('Reloaded the latest revision. Your draft stays restorable.')
  }

  function mergeWithServer() {
    if (!conflict?.server) return
    setToken(conflict.server.currentRevisionId || null)
    setConflict(null)
    setNotice(
      'Token updated to the latest revision. Review your content and save to overwrite it deliberately.'
    )
  }

  const markdownForCompare =
    fieldValue.contentFormat === 'richdoc'
      ? exportMarkdown(fieldValue.content).markdown
      : fieldValue.body

  return (
    <form
      {...unsaved.formProps}
      onSubmit={submit}
      className="flex max-w-[72ch] min-w-0 flex-col gap-5"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="The plan was not saved">
          {error.message}
        </Callout>
      ) : null}
      {notice ? (
        <Callout tone="info" role="status" label="Plan updated">
          {notice}
        </Callout>
      ) : null}
      <DraftBanner
        draft={drafts.pendingDraft}
        stale={drafts.stale}
        status={drafts.status}
        error={drafts.error}
        savedAt={drafts.savedAt}
        onRestore={restoreDraft}
        onDiscard={drafts.discard}
      />
      {conflict ? (
        <ConflictPanel
          expectedRevisionId={conflict.expectedRevisionId}
          server={conflict.server}
          loading={conflict.loading}
          yoursTitle={title}
          yours={toDiffable(fieldValue, markdownForCompare)}
          pending={pending}
          onReload={reloadServer}
          onMerge={mergeWithServer}
        />
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor="plan-title" className="text-fg text-small font-medium">
          Title
        </label>
        <Input
          id="plan-title"
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={300}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="plan-kind" className="text-fg text-small font-medium">
          Plan type
        </label>
        <NativeSelect
          id="plan-kind"
          name="kind"
          defaultValue={plan?.kind ?? 'exploration'}
          className="w-56"
        >
          <option value="exploration">Exploration</option>
          <option value="project">Project</option>
          <option value="goal-plan">Goal Plan</option>
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1">
        <label
          htmlFor="plan-summary"
          className="text-fg text-small font-medium"
        >
          Summary
        </label>
        <Textarea
          id="plan-summary"
          name="summary"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          maxLength={5000}
          rows={2}
        />
      </div>
      <RichDocFieldHost
        key={fieldEpoch}
        id="plan-body"
        label="Plan body"
        projectId={projectId}
        initialFormat={initial.contentFormat}
        markdown={
          initial.contentFormat === 'markdown'
            ? initial.body
            : markdownProjection
        }
        richdoc={initial.contentFormat === 'richdoc' ? initial.content : null}
        members={members ?? []}
        onChange={setFieldValue}
      />
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          Save plan
        </Button>
      </div>
    </form>
  )
}
