'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { useRouter } from 'next/navigation'
import { useState, useRef } from 'react'

/**
 * Portal reply form. Posts to the portal route family, which resolves the
 * client grant before recording anything under the portal user.
 */
export function PortalReplyForm({
  endpoint,
  label,
}: {
  endpoint: string
  label: string
}) {
  const router = useRouter()
  const [body, setBody] = useState('')
  const requestId = useRef<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !body.trim()) return
    requestId.current ??= crypto.randomUUID()
    setPending(true)
    setError(null)
    let response: Response | null = null
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body: body.trim(),
          ...(endpoint.includes('/discussions/')
            ? { requestId: requestId.current }
            : {}),
        }),
      })
    } catch {
      setError('The reply could not be posted.')
      setPending(false)
      return
    }
    const payload = (await response.json().catch(() => null)) as {
      data?: unknown
      error?: { message?: string } | null
    } | null
    setPending(false)
    if (!response.ok || !payload?.data) {
      setError(payload?.error?.message ?? 'The reply could not be posted.')
      return
    }
    setBody('')
    requestId.current = null
    router.refresh()
  }

  return (
    <form
      data-slot="portal-reply-form"
      onSubmit={submit}
      className="flex flex-col gap-3"
    >
      <label
        htmlFor={`portal-reply-${label}`}
        className="text-fg text-[12.5px] font-medium"
      >
        {label}
      </label>
      <ProjectsTextarea
        id={`portal-reply-${label}`}
        value={body}
        disabled={pending}
        rows={4}
        required
        onChange={(event) => {
          setBody(event.target.value)
          requestId.current = null
        }}
        placeholder="Write a reply…"
      />
      {error ? (
        <p role="alert" className="text-bad text-[12.5px]">
          {error}
        </p>
      ) : null}
      <div>
        <ProjectsButton type="submit" disabled={pending || !body.trim()}>
          {pending ? 'Posting…' : 'Reply'}
        </ProjectsButton>
      </div>
    </form>
  )
}
