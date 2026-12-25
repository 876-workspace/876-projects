'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Issue } from '@876/projects/contracts'

import { toast } from '@/components/ui/components/sonner'
import { issuesClient } from '@/lib/client'
import { ActionButton } from '@/design-system/primitives/action-button'

function neighboursAfterMove(
  subIssues: readonly Issue[],
  from: number,
  to: number
): { beforeIssueRef?: string; afterIssueRef?: string } | null {
  if (from === to || from < 0 || to < 0) return null
  const ordered = [...subIssues]
  const [moved] = ordered.splice(from, 1)
  if (!moved) return null
  ordered.splice(to, 0, moved)
  const index = ordered.findIndex((item) => item.id === moved.id)
  return {
    ...(ordered[index + 1]
      ? { beforeIssueRef: ordered[index + 1]!.identifier }
      : {}),
    ...(ordered[index - 1]
      ? { afterIssueRef: ordered[index - 1]!.identifier }
      : {}),
  }
}

export function IssueSubIssues({
  issue,
  subIssues,
  goalWord,
  canEdit = true,
}: {
  issue: Issue
  subIssues: readonly Issue[]
  goalWord: string
  canEdit?: boolean
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [bulkText, setBulkText] = useState('')
  const [showBulk, setShowBulk] = useState(false)
  const [hideDone, setHideDone] = useState(false)
  const [pending, setPending] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const titles = bulkText
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter(Boolean)
  const completed = subIssues.filter(
    (item) => item.state?.category === 'completed'
  ).length
  const visible = subIssues.filter(
    (item) => !hideDone || item.state?.category !== 'completed'
  )
  const groups = Array.from(
    visible.reduce((map, item) => {
      const key = item.goal?.name ?? `No ${goalWord}`
      const group = map.get(key) ?? []
      group.push(item)
      map.set(key, group)
      return map
    }, new Map<string, Issue[]>())
  )

  async function create(nextTitles: string[]) {
    if (pending || nextTitles.length < 1 || nextTitles.length > 50) return
    setPending(true)
    const result = await issuesClient.createSubIssues(
      issue.identifier,
      nextTitles
    )
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    setTitle('')
    setBulkText('')
    setShowBulk(false)
    router.refresh()
  }

  async function move(item: Issue, to: number) {
    if (pending || !canEdit) return
    const from = subIssues.findIndex((candidate) => candidate.id === item.id)
    const neighbours = neighboursAfterMove(subIssues, from, to)
    if (!neighbours) return
    setPending(true)
    const result = await issuesClient.reorder(item.identifier, neighbours)
    setPending(false)
    if (result.error) {
      toast.error(result.error.message)
      return
    }
    router.refresh()
  }

  function dropOn(target: Issue) {
    if (!draggingId || draggingId === target.id) return
    const from = subIssues.findIndex((item) => item.id === draggingId)
    const to = subIssues.findIndex((item) => item.id === target.id)
    setDraggingId(null)
    if (from < 0 || to < 0) return
    void move(subIssues[from]!, to)
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-fg-muted text-caption">
          {completed} of {subIssues.length} done
        </span>
        <label className="text-caption flex items-center gap-2">
          <input
            type="checkbox"
            checked={hideDone}
            onChange={(event) => setHideDone(event.target.checked)}
          />
          Hide done
        </label>
      </div>
      {groups.length ? (
        <h3 className="text-fg-muted text-caption font-medium">
          Child work by {goalWord}
        </h3>
      ) : null}
      {groups.map(([goal, items]) => (
        <div key={goal}>
          <h3 className="text-fg-muted text-caption font-medium">{goal}</h3>
          <ul className="divide-line divide-y">
            {items.map((item) => {
              const index = subIssues.findIndex(
                (candidate) => candidate.id === item.id
              )
              return (
                <li
                  key={item.id}
                  onDragOver={(event) => {
                    if (draggingId) event.preventDefault()
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    dropOn(item)
                  }}
                  className="flex min-h-9 items-center gap-2 py-2"
                >
                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        draggable
                        aria-label={`Drag ${item.identifier}`}
                        title={`Drag ${item.identifier}`}
                        onDragStart={() => setDraggingId(item.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className="text-fg-muted hover:text-fg cursor-grab px-1 text-xs"
                      >
                        ⠿
                      </button>
                      <span className="flex flex-col">
                        <button
                          type="button"
                          aria-label={`Move ${item.identifier} up`}
                          title={`Move ${item.identifier} up`}
                          disabled={pending || index <= 0}
                          onClick={() => void move(item, index - 1)}
                          className="text-fg-muted hover:text-fg px-1 text-[10px] leading-3 disabled:opacity-30"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${item.identifier} down`}
                          title={`Move ${item.identifier} down`}
                          disabled={pending || index >= subIssues.length - 1}
                          onClick={() => void move(item, index + 1)}
                          className="text-fg-muted hover:text-fg px-1 text-[10px] leading-3 disabled:opacity-30"
                        >
                          ▼
                        </button>
                      </span>
                    </>
                  ) : null}
                  <Link
                    href={`/issues/${encodeURIComponent(item.identifier)}`}
                    className="text-small focus-visible:outline-info min-w-0 flex-1 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span className="font-mono">{item.identifier}</span>{' '}
                    {item.title}
                  </Link>
                  <span className="text-fg-muted text-caption">
                    {item.state?.name ?? item.status}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {canEdit ? (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (!title.trim()) return
              void create([title.trim()])
            }}
            className="flex gap-2"
          >
            <input
              aria-label="Sub-issue title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={300}
              placeholder="Add sub-issue"
              className="border-line bg-surface-1 text-small min-w-0 flex-1 rounded border px-2 py-1"
            />
            <ActionButton
              variant={null}
              size={null}
              busy={pending}
              type="submit"
              disabled={!title.trim()}
              className="text-info text-small disabled:opacity-50"
            >
              Add sub-issue
            </ActionButton>
          </form>
          <button
            type="button"
            onClick={() => setShowBulk((value) => !value)}
            className="text-info text-small"
          >
            Add several
          </button>
          {showBulk ? (
            <div className="space-y-2">
              <textarea
                aria-label="Sub-issue titles, one per line"
                value={bulkText}
                onChange={(event) => setBulkText(event.target.value)}
                rows={4}
                placeholder="One title per line"
                className="border-line bg-surface-1 text-small w-full rounded border p-2"
              />
              <p className="text-fg-muted text-caption">
                Preview: {titles.length} sub-issues
                {titles.length > 50 ? ' (maximum 50)' : ''}
              </p>
              <ul className="text-caption list-inside list-disc">
                {titles.slice(0, 50).map((value, index) => (
                  <li key={`${index}-${value}`}>{value}</li>
                ))}
              </ul>
              <ActionButton
                variant={null}
                size={null}
                busy={pending}
                type="button"
                disabled={titles.length < 1 || titles.length > 50}
                onClick={() => void create(titles)}
                className="text-info text-small disabled:opacity-50"
              >
                Create {titles.length} sub-issues
              </ActionButton>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
