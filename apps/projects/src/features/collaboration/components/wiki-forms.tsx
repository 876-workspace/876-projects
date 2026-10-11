'use client'

import { exportMarkdown } from '@876/projects/richdoc'
import type { RichDocFieldValue } from '@876/projects-ui/richdoc/field'
import { richDocFieldIsEmpty } from '@876/projects-ui/richdoc/field'
import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { wikiClient } from '@/lib/client/collaboration'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import type { UiWikiPage, UiWikiRevision } from '@/types/collaboration'
import type { MentionMember } from '@/types/collaboration'
import type { DraftScope } from '../drafts'
import {
  ConflictPanel,
  conflictDetailsOf,
  type ConflictServerState,
} from './conflict-panel'
import { DraftBanner } from './draft-banner'
import type { DiffableBody } from './revision-diff'
import { RichDocFieldHost } from './richdoc-field'
import { useDraft } from './use-draft'
import { WikiRevisionList } from './wiki-revision-list'

import type { WikiPageOption } from '@/types/collaboration'

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200)
}

function initialFieldValue(
  page: UiWikiPage | null | undefined,
  initialBody: string
): RichDocFieldValue {
  if (page?.contentFormat === 'richdoc') {
    const richdoc = parseStoredRichDoc(page.content)
    if (richdoc) return { contentFormat: 'richdoc', content: richdoc }
  }
  return { contentFormat: 'markdown', body: page ? initialBody : '' }
}

export function WikiPageForm({
  projectId,
  page,
  pages,
  members,
  parentPageId,
  initialBody,
  draftScope,
}: {
  projectId: string
  page?: UiWikiPage | null
  pages: readonly WikiPageOption[]
  members: readonly MentionMember[]
  parentPageId?: string | null
  initialBody: string
  draftScope?: DraftScope | null
}) {
  const router = useRouter()
  const [title, setTitle] = useState(page?.title ?? '')
  const [initial, setInitial] = useState<RichDocFieldValue>(() =>
    initialFieldValue(page, initialBody)
  )
  const [markdownProjection, setMarkdownProjection] = useState(initialBody)
  const [fieldValue, setFieldValue] = useState<RichDocFieldValue>(initial)
  const [fieldEpoch, setFieldEpoch] = useState(0)
  const [parent, setParent] = useState<string>(
    parentPageId ?? page?.parentId ?? ''
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(
    page?.currentRevisionId ?? null
  )
  const [conflict, setConflict] = useState<{
    expectedRevisionId: string | null
    server: ConflictServerState | null
    loading: boolean
  } | null>(null)

  const editing = page !== null && page !== undefined
  const initialTitle = page?.title ?? ''

  const drafts = useDraft({
    scope: draftScope ?? null,
    baseRevisionId: token,
    title,
    summary: null,
    value: fieldValue,
    initialTitle,
    initialSummary: null,
    initialValue: initial,
  })

  function applyLoaded(
    nextTitle: string,
    nextValue: RichDocFieldValue,
    nextMarkdown: string
  ) {
    setTitle(nextTitle)
    setInitial(nextValue)
    setMarkdownProjection(nextMarkdown)
    setFieldValue(nextValue)
    setFieldEpoch((epoch) => epoch + 1)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !title.trim()) return
    if (!editing && richDocFieldIsEmpty(fieldValue)) return
    setPending(true)
    setError(null)
    setNotice(null)
    // Editing keeps the Markdown "clear to keep" behavior; new pages and
    // rich edits always send an explicit body.
    const content =
      fieldValue.contentFormat === 'richdoc'
        ? { contentFormat: 'richdoc' as const, content: fieldValue.content }
        : fieldValue.body.trim() || !editing
          ? { body: fieldValue.body }
          : {}
    const params = {
      title: title.trim(),
      ...content,
      ...(parent ? { parentPageId: parent } : { parentPageId: null }),
      ...(editing && token ? { expectedRevisionId: token } : {}),
    }
    const result = editing
      ? await wikiClient.update(projectId, page.id, params)
      : await wikiClient.create(projectId, {
          title: title.trim(),
          ...(fieldValue.contentFormat === 'richdoc'
            ? {
                contentFormat: 'richdoc' as const,
                content: fieldValue.content,
              }
            : { body: fieldValue.body }),
          ...(slugify(title.trim()) ? { slug: slugify(title.trim()) } : {}),
          ...(parent ? { parentPageId: parent } : {}),
        })
    setPending(false)
    if (result.error || !result.data) {
      // Final-keypress flush: the failed save's exact state is kept.
      drafts.flush()
      const conflictDetails = conflictDetailsOf(result.error ?? null)
      if (editing && conflictDetails) {
        setConflict({
          expectedRevisionId: conflictDetails.expectedRevisionId,
          server: null,
          loading: true,
        })
        const fresh = await wikiClient.retrieve(projectId, page.id)
        if (fresh.error || !fresh.data) {
          setError(
            fresh.error ?? {
              code: 'projects/wiki-reload-failed',
              message: 'The latest revision could not be loaded.',
            }
          )
          setConflict((current) =>
            current ? { ...current, loading: false } : current
          )
          return
        }
        const rich =
          fresh.data.contentFormat === 'richdoc'
            ? parseStoredRichDoc(fresh.data.content)
            : null
        setConflict({
          expectedRevisionId: conflictDetails.expectedRevisionId,
          server: {
            title: fresh.data.title,
            summary: null,
            body:
              rich && fresh.data.contentFormat === 'richdoc'
                ? {
                    contentFormat: 'richdoc',
                    body: fresh.data.body,
                    content: rich,
                  }
                : { contentFormat: 'markdown', body: fresh.data.body },
            currentRevisionId: fresh.data.currentRevisionId ?? '',
          },
          loading: false,
        })
        return
      }
      setError(
        result.error ?? {
          code: 'projects/wiki-save-failed',
          message: 'The wiki page could not be saved.',
        }
      )
      return
    }
    drafts.clear()
    router.push(
      `/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(result.data.slug)}`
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
      restored.value,
      restored.value.contentFormat === 'markdown'
        ? restored.value.body
        : exportMarkdown(restored.value.content).markdown
    )
  }

  function reloadServer() {
    if (!conflict?.server) return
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
      summary: null,
      value: nextValue,
    })
    applyLoaded(server.title, nextValue, server.body.body)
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

  const yours: DiffableBody =
    fieldValue.contentFormat === 'markdown'
      ? { contentFormat: 'markdown', body: fieldValue.body }
      : {
          contentFormat: 'richdoc',
          body: exportMarkdown(fieldValue.content).markdown,
          content: fieldValue.content,
        }

  return (
    <section
      aria-label={editing ? 'Edit wiki page' : 'New wiki page'}
      className="min-w-0"
    >
      <form
        data-slot="wiki-page-form"
        onSubmit={submit}
        className="flex min-w-0 flex-col gap-3"
      >
        {error ? (
          <ProjectsNotice
            title="The page was not saved"
            description={error.message}
          />
        ) : null}
        {notice ? (
          <ProjectsNotice
            title="Page updated"
            description={notice}
            tone="info"
          />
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
            yours={yours}
            pending={pending}
            onReload={reloadServer}
            onMerge={mergeWithServer}
          />
        ) : null}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="wiki-title"
            className="text-fg text-[12.5px] font-medium"
          >
            Title
          </label>
          <ProjectsInput
            id="wiki-title"
            value={title}
            disabled={pending}
            maxLength={300}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Page title"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="wiki-parent"
            className="text-fg text-[12.5px] font-medium"
          >
            Parent page
          </label>
          <ProjectsNativeSelect
            id="wiki-parent"
            value={parent}
            disabled={pending}
            onChange={(event) => setParent(event.target.value)}
            className="w-full"
          >
            <option value="">Top level</option>
            {pages
              .filter((option) => option.id !== page?.id)
              .map((option) => (
                <option key={option.id} value={option.id}>
                  {option.title}
                </option>
              ))}
          </ProjectsNativeSelect>
        </div>
        <RichDocFieldHost
          key={fieldEpoch}
          id="wiki-body"
          label="Body"
          projectId={projectId}
          initialFormat={initial.contentFormat}
          markdown={
            initial.contentFormat === 'markdown'
              ? initial.body
              : markdownProjection
          }
          richdoc={initial.contentFormat === 'richdoc' ? initial.content : null}
          members={members}
          onChange={setFieldValue}
        />
        <div className="flex justify-end">
          <ProjectsButton
            type="submit"
            disabled={
              pending ||
              !title.trim() ||
              (!editing && richDocFieldIsEmpty(fieldValue))
            }
          >
            {pending
              ? 'Saving…'
              : editing
                ? 'Save new revision'
                : 'Create page'}
          </ProjectsButton>
        </div>
      </form>
    </section>
  )
}

export function WikiRevisionHistory({
  projectId,
  pageRef,
  page,
  revisions,
}: {
  projectId: string
  pageRef: string
  page: UiWikiPage
  revisions: readonly UiWikiRevision[]
}) {
  return (
    <WikiRevisionList
      projectId={projectId}
      pageRef={pageRef}
      pageTitle={page.title}
      revisions={revisions}
      currentRevisionId={page.currentRevisionId}
    />
  )
}
