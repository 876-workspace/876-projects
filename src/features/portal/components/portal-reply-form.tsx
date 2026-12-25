'use client'
import { useRouter } from 'next/navigation'
import { useState, useRef } from 'react'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'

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
  const unsaved = useDraftGuard(body.trim() !== '')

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
      {unsaved.prompt}
      <label
        htmlFor={`portal-reply-${label}`}
        className="text-fg text-small font-medium"
      >
        {label}
      </label>
      <Textarea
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
        <p role="alert" className="text-bad text-small">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" loading={pending} disabled={!body.trim()}>
          Reply
        </Button>
      </div>
    </form>
  )
}
