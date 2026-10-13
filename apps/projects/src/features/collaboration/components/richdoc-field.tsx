'use client'

import type { PickedReference } from '@876/projects-ui/richdoc/editor'
import {
  RichDocField,
  type RichDocFieldValue,
} from '@876/projects-ui/richdoc/field'
import type { RichDoc } from '@876/projects/richdoc'
import { useMemo, useRef, useState } from 'react'

import { createReferenceResolver } from '@/lib/client/references'
import type { MentionMember } from '@/types/collaboration'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { createArtifactSource } from './artifact-source'

import { issuesClient } from '@/lib/client/projects'
import type { IssueSearchMatch } from '@/types/issues'

type PickerTarget = 'issue' | 'milestone' | 'run' | 'software-entity'

/** App-internal target picker; exported for tests. Hosts use RichDocFieldHost. */
export function ReferencePicker({
  projectId,
  onResolve,
}: {
  projectId: string
  onResolve: (picked: PickedReference | null) => void
}) {
  const [targetType, setTargetType] = useState<PickerTarget>('issue')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly IssueSearchMatch[]>([])
  const [targetId, setTargetId] = useState('')
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const searchSeq = useRef(0)

  async function searchIssues() {
    const needle = query.trim()
    if (!needle) return
    const seq = (searchSeq.current += 1)
    setPending(true)
    setError(null)
    const result = await issuesClient.search({ q: needle, projectId })
    if (searchSeq.current !== seq) return
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/reference-search-failed',
          message: 'Matching issues could not be loaded.',
        }
      )
      return
    }
    setResults(result.data.results)
  }

  async function verify() {
    const id = targetId.trim()
    if (!id || targetType === 'software-entity') return
    setPending(true)
    setError(null)
    const resolve = createReferenceResolver()
    const live = await resolve(targetType, id)
    setPending(false)
    if (!live) {
      setError({
        code: 'projects/reference-unavailable',
        message:
          'That target is missing, deleted, or inaccessible. Insert with a manual title to keep a readable fallback.',
      })
      setStatus(null)
      return
    }
    setTitle(live.title)
    setStatus(live.status ?? null)
  }

  function selectMatch(match: IssueSearchMatch) {
    setTargetId(match.id)
    setTitle(`${match.identifier} · ${match.title}`)
    setStatus(match.stateName)
    setResults([])
  }

  const canInsert = targetId.trim() !== '' && title.trim() !== ''

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pick a project reference"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onResolve(null)
      }}
    >
      <div className="bg-surface border-line shadow-modal flex w-full flex-col gap-3 rounded-t-[18px] border p-[18px] sm:max-w-lg sm:rounded-[18px]">
        <div className="flex items-center justify-between">
          <h2 className="text-fg text-[13.5px] font-medium">
            Pick a project reference
          </h2>
          <ProjectsButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onResolve(null)}
          >
            Cancel
          </ProjectsButton>
        </div>
        {error ? (
          <ProjectsNotice
            title="The reference could not be resolved"
            description={error.message}
          />
        ) : null}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="rd-ref-type"
            className="text-fg text-[12.5px] font-medium"
          >
            Target type
          </label>
          <ProjectsNativeSelect
            id="rd-ref-type"
            value={targetType}
            disabled={pending}
            onChange={(event) => {
              setTargetType(event.target.value as PickerTarget)
              setError(null)
              setResults([])
              setStatus(null)
            }}
            className="w-full"
          >
            <option value="issue">Issue</option>
            <option value="milestone">Milestone</option>
            <option value="run">Run</option>
            <option value="software-entity">Software entity</option>
          </ProjectsNativeSelect>
        </div>
        {targetType === 'issue' ? (
          <div className="flex flex-col gap-1">
            <label
              htmlFor="rd-ref-search"
              className="text-fg text-[12.5px] font-medium"
            >
              Search issues
            </label>
            <div className="flex gap-2">
              <ProjectsInput
                id="rd-ref-search"
                value={query}
                disabled={pending}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void searchIssues()
                  }
                }}
                placeholder="Title, identifier, or keyword"
              />
              <ProjectsButton
                type="button"
                variant="secondary"
                disabled={pending || !query.trim()}
                onClick={() => void searchIssues()}
              >
                {pending ? 'Searching…' : 'Search'}
              </ProjectsButton>
            </div>
            {results.length > 0 ? (
              <ul className="border-line flex max-h-44 flex-col gap-1 overflow-y-auto rounded-[10px] border p-1">
                {results.map((match) => (
                  <li key={match.id}>
                    <button
                      type="button"
                      className="hover:bg-surface-2 text-fg w-full rounded px-2 py-1 text-left text-[12.5px]"
                      onClick={() => selectMatch(match)}
                    >
                      {match.identifier} · {match.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <label
            htmlFor="rd-ref-id"
            className="text-fg text-[12.5px] font-medium"
          >
            Target ID
          </label>
          <div className="flex gap-2">
            <ProjectsInput
              id="rd-ref-id"
              value={targetId}
              disabled={pending}
              onChange={(event) => setTargetId(event.target.value)}
              placeholder={
                targetType === 'issue' ? 'iss_…' : `${targetType} ID`
              }
            />
            {targetType !== 'software-entity' ? (
              <ProjectsButton
                type="button"
                variant="secondary"
                disabled={pending || !targetId.trim()}
                onClick={() => void verify()}
              >
                Verify
              </ProjectsButton>
            ) : null}
          </div>
          {status ? (
            <p className="text-fg-muted text-[11.5px]">Status: {status}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <label
            htmlFor="rd-ref-title"
            className="text-fg text-[12.5px] font-medium"
          >
            Fallback title
          </label>
          <ProjectsInput
            id="rd-ref-title"
            value={title}
            disabled={pending}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Readable title kept with the reference"
          />
        </div>
        <ProjectsButton
          type="button"
          disabled={!canInsert}
          onClick={() =>
            onResolve({
              targetType,
              targetId: targetId.trim(),
              title: title.trim(),
            })
          }
        >
          Insert reference
        </ProjectsButton>
      </div>
    </div>
  )
}

/**
 * App-owned body field: shared Plan-profile editing plus the host
 * reference picker over typed BFFs. Requests, navigation, and session
 * stay in the app; values flow out through onChange.
 */
export function RichDocFieldHost({
  id,
  label,
  projectId,
  initialFormat,
  markdown,
  richdoc,
  members,
  disabled,
  rows,
  onChange,
}: {
  id: string
  label: string
  projectId: string
  initialFormat: 'markdown' | 'richdoc'
  markdown: string
  richdoc?: RichDoc | null
  members: readonly MentionMember[]
  disabled?: boolean
  rows?: number
  onChange: (value: RichDocFieldValue) => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const pendingRef = useRef<((picked: PickedReference | null) => void) | null>(
    null
  )

  function onPickReference(): Promise<PickedReference | null> {
    return new Promise((resolve) => {
      pendingRef.current = resolve
      setPickerOpen(true)
    })
  }

  function settle(picked: PickedReference | null) {
    setPickerOpen(false)
    pendingRef.current?.(picked)
    pendingRef.current = null
  }

  const artifactSource = useMemo(
    () => createArtifactSource(projectId),
    [projectId]
  )

  return (
    <>
      <RichDocField
        id={id}
        label={label}
        initialFormat={initialFormat}
        markdown={markdown}
        richdoc={richdoc}
        members={members}
        disabled={disabled}
        rows={rows}
        onPickReference={onPickReference}
        artifactSource={artifactSource}
        onChange={onChange}
      />
      {pickerOpen ? (
        <ReferencePicker projectId={projectId} onResolve={settle} />
      ) : null}
    </>
  )
}
