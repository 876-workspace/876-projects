'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ActionButton } from '@/design-system/primitives/action-button'

type PageLink = { pageId: string }
export function TeamspacePageLinksManager({
  teamspaceId,
  pages,
}: {
  teamspaceId: string
  pages: PageLink[]
}) {
  const router = useRouter()
  const [pageId, setPageId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function mutate(
    path: string,
    method: 'POST' | 'DELETE',
    body?: unknown
  ) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        setError(payload?.error ?? 'The page link could not be changed.')
        return false
      }
      router.refresh()
      return true
    } catch {
      setError('The page link could not be changed.')
      return false
    } finally {
      setBusy(false)
    }
  }
  const base = `/api/docs-teamspaces/${encodeURIComponent(teamspaceId)}/pages`
  return (
    <section className="rounded-control border-line bg-raised border p-4">
      <h2 className="text-fg text-small font-semibold">
        Docs page navigation links
      </h2>
      <p className="text-fg-muted text-caption mt-1">
        Links organize navigation only. Every page still checks access through
        its Project and Team.
      </p>
      {error ? (
        <p role="alert" className="text-danger text-caption mt-2">
          {error}
        </p>
      ) : null}
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!pageId) return
          if (await mutate(base, 'POST', { pageId })) setPageId('')
        }}
      >
        <label className="text-fg text-caption flex min-w-0 flex-1 flex-col gap-1">
          Docs page ID
          <input
            required
            value={pageId}
            onChange={(event) => setPageId(event.target.value)}
            className="rounded-control border-line min-w-0 border px-3 py-2"
          />
        </label>
        <ActionButton
          variant={null}
          size={null}
          busy={busy}
          type="submit"
          disabled={!pageId}
          className="rounded-control bg-accent text-on-accent text-caption self-end px-3 py-2"
        >
          Link page
        </ActionButton>
      </form>
      <ul className="divide-line mt-3 divide-y">
        {pages.map((page) => (
          <li
            key={page.pageId}
            className="flex items-center justify-between gap-3 py-2"
          >
            <code className="text-caption">{page.pageId}</code>
            <ActionButton
              variant={null}
              size={null}
              busy={busy}

              onClick={() =>
                void mutate(
                  `${base}/${encodeURIComponent(page.pageId)}`,
                  'DELETE'
                )
              }
              className="text-danger text-caption underline"
            >
              Unlink
            </ActionButton>
          </li>
        ))}
      </ul>
      {pages.length === 0 ? (
        <p className="text-fg-muted text-caption mt-2">No Docs pages linked.</p>
      ) : null}
    </section>
  )
}
