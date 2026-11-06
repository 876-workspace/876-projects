'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Release, ReleaseStatus } from '@876/projects'

function formatDate(unixSeconds: number | null): string {
  if (!unixSeconds) return '—'
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function ReleasesView({
  projectId,
  initialReleases,
  canEdit,
}: {
  projectId: string
  initialReleases: readonly Release[]
  canEdit: boolean
}) {
  const [releases, setReleases] = useState<Release[]>([...initialReleases])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [releaseDateInput, setReleaseDateInput] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const releaseDate = releaseDateInput
        ? Math.floor(Date.parse(releaseDateInput) / 1000)
        : null
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/releases`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
            releaseDate:
              releaseDate !== null && !Number.isNaN(releaseDate)
                ? releaseDate
                : null,
          }),
        }
      )
      const json = (await res.json().catch(() => ({}))) as {
        data?: Release
        error?: string | { message?: string }
      }
      if (!res.ok || !json.data) {
        const msg =
          typeof json.error === 'string'
            ? json.error
            : json.error?.message ?? 'Could not create release.'
        setError(msg)
        return
      }
      setReleases((prev) => [json.data!, ...prev])
      setName('')
      setDescription('')
      setReleaseDateInput('')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleStatusChange(releaseId: string, status: ReleaseStatus) {
    setError(null)
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(releaseId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      }
    )
    const json = (await res.json().catch(() => ({}))) as {
      data?: Release
      error?: string | { message?: string }
    }
    if (!res.ok || !json.data) {
      setError(
        typeof json.error === 'string'
          ? json.error
          : json.error?.message ?? 'Could not update release.'
      )
      return
    }
    setReleases((prev) =>
      prev.map((item) => (item.id === releaseId ? json.data! : item))
    )
  }

  return (
    <div className="space-y-6">
      {canEdit ? (
        <form
          onSubmit={handleCreate}
          className="border-border-subtle bg-surface-raised space-y-3 rounded-lg border p-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-fg-muted mb-1 block font-medium">
                Release name
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="v1.0.0"
                required
                className="border-border-subtle bg-surface text-fg w-full rounded-md border px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="text-fg-muted mb-1 block font-medium">
                Target release date
              </span>
              <input
                type="date"
                value={releaseDateInput}
                onChange={(e) => setReleaseDateInput(e.target.value)}
                className="border-border-subtle bg-surface text-fg w-full rounded-md border px-2.5 py-1.5 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="text-fg-muted mb-1 block font-medium">
                Description
              </span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Release notes or summary"
                className="border-border-subtle bg-surface text-fg w-full rounded-md border px-2.5 py-1.5 text-sm"
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-2">
            {error ? (
              <p role="alert" className="text-danger text-xs">
                {error}
              </p>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="bg-fg text-bg rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {submitting ? 'Creating…' : 'New release'}
            </button>
          </div>
        </form>
      ) : null}

      {releases.length === 0 ? (
        <div className="border-border-subtle text-fg-muted rounded-lg border p-6 text-sm">
          No releases yet for this project.
        </div>
      ) : (
        <div className="border-border-subtle divide-border-subtle divide-y rounded-lg border">
          {releases.map((release) => (
            <div
              key={release.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Link
                    href={`/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}`}
                    className="text-fg font-medium hover:underline"
                  >
                    {release.name}
                  </Link>
                  <span className="border-border-subtle text-fg-muted rounded-full border px-2 py-0.5 text-xs capitalize">
                    {release.status}
                  </span>
                </div>
                {release.description ? (
                  <p className="text-fg-muted mt-0.5 truncate text-xs">
                    {release.description}
                  </p>
                ) : null}
              </div>
              <div className="text-fg-muted flex items-center gap-4 text-xs">
                <span>Target: {formatDate(release.releaseDate)}</span>
                {release.releasedAt ? (
                  <span>Released: {formatDate(release.releasedAt)}</span>
                ) : null}
                {canEdit && release.status === 'planned' ? (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(release.id, 'released')}
                    className="border-border-subtle text-fg hover:bg-surface-raised rounded-md border px-2 py-1 text-xs"
                  >
                    Mark released
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
