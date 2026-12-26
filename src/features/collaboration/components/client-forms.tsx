'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { clientGrantsClient } from '@/lib/client/collaboration'
import type { MentionMember } from '@/types/collaboration'
import { Card, CardContent } from '@/design-system/data/card'
import { SectionHeading } from '@/components/patterns/section'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const GRANT_FLAGS = [
  { key: 'allowComments', label: 'Item comments' },
  { key: 'allowDiscussions', label: 'Project posts' },
  { key: 'allowFiles', label: 'Files' },
  { key: 'allowTime', label: 'Time' },
  { key: 'allowInvoices', label: 'Invoices' },
] as const

type GrantFlagKey = (typeof GRANT_FLAGS)[number]['key']

/**
 * Invites an existing organization member as a client on the project.
 *
 * Clients must already hold a 876 account in the organization: the picker
 * searches org members, and the invite records the grant plus a
 * notification with a copyable portal link. There is no email step.
 */
export function GrantInviteForm({ projectId }: { projectId: string }) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<readonly MentionMember[]>([])
  const [selected, setSelected] = useState<MentionMember | null>(null)
  const [flags, setFlags] = useState<Record<GrantFlagKey, boolean>>({
    allowComments: true,
    allowDiscussions: true,
    allowFiles: true,
    allowTime: true,
    allowInvoices: true,
  })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (query.trim().length < 2) return
    const controller = new AbortController()
    abortRef.current = controller
    const timer = window.setTimeout(async () => {
      const result = await clientGrantsClient.searchMembers(
        projectId,
        query.trim(),
        controller.signal
      )
      if (controller.signal.aborted) return
      if (result.error || !result.data) {
        setOptions([])
        return
      }
      setOptions(
        result.data.map((member) => ({
          userId: member.userId,
          label: member.label,
        }))
      )
    }, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [projectId, query])

  function onQueryChange(next: string) {
    setQuery(next)
    if (next.trim().length < 2) {
      abortRef.current?.abort()
      setOptions([])
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !selected) return
    setPending(true)
    setError(null)
    const result = await clientGrantsClient.invite(projectId, {
      userId: selected.userId,
      ...flags,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/grant-invite-failed',
          message: 'The client could not be invited.',
        }
      )
      return
    }
    setSelected(null)
    setQuery('')
    unsaved.markClean()
    router.refresh()
  }

  function toggleFlag(key: GrantFlagKey) {
    setFlags((current) => ({ ...current, [key]: !current[key] }))
  }

  return (
    <section aria-label="Invite a client" className="min-w-0">
      <Card>
        <CardContent>
          <form
            {...unsaved.formProps}
            data-slot="grant-invite-form"
            onSubmit={submit}
            className="flex max-w-[72ch] flex-col gap-3"
          >
            {unsaved.prompt}
            <SectionHeading title="Invite a client" />
            {error ? (
              <Callout
                tone="negative"
                role="alert"
                label="The client was not invited"
              >
                {error.message}
              </Callout>
            ) : null}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="grant-member-search"
                className="text-fg text-small font-medium"
              >
                Organization member
              </label>
              {selected ? (
                <p className="text-fg text-small flex items-center gap-2">
                  {selected.label}{' '}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelected(null)}
                  >
                    Change
                  </Button>
                </p>
              ) : (
                <>
                  <Input
                    id="grant-member-search"
                    value={query}
                    disabled={pending}
                    onChange={(event) => onQueryChange(event.target.value)}
                    placeholder="Search by name or email (min 2 characters)"
                    role="combobox"
                    aria-expanded={options.length > 0}
                    aria-controls="grant-member-options"
                  />
                  {options.length > 0 ? (
                    <ul
                      id="grant-member-options"
                      role="listbox"
                      className="border-line rounded-[10px] border p-1"
                    >
                      {options.map((option) => (
                        <li
                          key={option.userId}
                          role="option"
                          aria-selected={false}
                        >
                          <button
                            type="button"
                            className="hover:bg-filled text-fg text-small w-full rounded px-2 py-1 text-left"
                            onClick={() => {
                              setSelected(option)
                              setOptions([])
                            }}
                          >
                            {option.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
            <fieldset className="flex flex-col gap-1">
              <legend className="text-fg text-small font-medium">
                Portal access
              </legend>
              {GRANT_FLAGS.map((flag) => (
                <label
                  key={flag.key}
                  className="text-fg text-small flex items-center gap-2"
                >
                  <input
                    type="checkbox"
                    className="accent-primary size-4"
                    checked={flags[flag.key]}
                    disabled={pending}
                    onChange={() => toggleFlag(flag.key)}
                  />
                  {flag.label}
                </label>
              ))}
            </fieldset>
            <div className="flex justify-end">
              <Button type="submit" loading={pending} disabled={!selected}>
                Invite client
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}

export function SharedFilesForm({ projectId }: { projectId: string }) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !url.trim()) return
    setPending(true)
    setError(null)
    let response: Response | null = null
    try {
      response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/attachments`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            url: url.trim(),
            ...(name.trim() ? { name: name.trim() } : {}),
          }),
        }
      )
    } catch {
      setError({
        code: 'projects/attachment-link-failed',
        message: 'The file could not be shared.',
      })
      setPending(false)
      return
    }
    const payload = (await response.json().catch(() => null)) as {
      data?: unknown
      error?: { code: string; message: string } | null
    } | null
    setPending(false)
    if (!response.ok || !payload?.data) {
      setError(
        payload?.error ?? {
          code: 'projects/attachment-link-failed',
          message: 'The file could not be shared.',
        }
      )
      return
    }
    setUrl('')
    setName('')
    unsaved.markClean()
    router.refresh()
  }

  return (
    <section aria-label="Share a file link" className="min-w-0">
      <Card>
        <CardContent>
          <form
            {...unsaved.formProps}
            data-slot="shared-files-form"
            onSubmit={submit}
            className="flex max-w-[72ch] flex-col gap-3"
          >
            {unsaved.prompt}
            <SectionHeading title="Share a file link" />
            <p className="text-fg-muted text-caption">
              Links stay internal until marked client visible. Only visible
              links appear in the client portal.
            </p>
            {error ? (
              <Callout
                tone="negative"
                role="alert"
                label="The file was not shared"
              >
                {error.message}
              </Callout>
            ) : null}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="shared-file-url"
                className="text-fg text-small font-medium"
              >
                File URL
              </label>
              <Input
                id="shared-file-url"
                value={url}
                disabled={pending}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://…"
                inputMode="url"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="shared-file-name"
                className="text-fg text-small font-medium"
              >
                Display name (optional)
              </label>
              <Input
                id="shared-file-name"
                value={name}
                disabled={pending}
                maxLength={300}
                onChange={(event) => setName(event.target.value)}
                placeholder="Kickoff deck"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={pending} disabled={!url.trim()}>
                Share file
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
