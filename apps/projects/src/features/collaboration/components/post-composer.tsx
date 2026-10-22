'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ProjectsDialog as Dialog,
  ProjectsDialogContent as DialogContent,
  ProjectsDialogTitle as DialogTitle,
  ProjectsDialogDescription as DialogDescription,
} from '@/design-system/overlays/projects-dialog'
import {
  RichDocField,
  richDocFieldIsEmpty,
  type RichDocFieldValue,
} from '@876/projects-ui/richdoc/field'
import { discussionsClient } from '@/lib/client/collaboration'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { MentionInput } from './mention-input'
import type { MentionMember } from '@/types/collaboration'

type Draft = {
  body: string
  rich: boolean
  value: RichDocFieldValue
  requestId: string
  expires: number
}
const prefix = '876-projects:posts:'
const expiry = 7 * 24 * 60 * 60 * 1000

function restoreDraft(key: string, orgId: string, userId: string): Draft {
  const empty: Draft = {
    body: '',
    rich: false,
    value: { contentFormat: 'markdown', body: '' },
    requestId: crypto.randomUUID(),
    expires: Date.now() + expiry,
  }
  try {
    for (const stored of Object.keys(localStorage))
      if (stored.startsWith(prefix)) {
        try {
          const draft = JSON.parse(localStorage.getItem(stored) ?? 'null')
          if (
            !stored.startsWith(
              `${prefix}${encodeURIComponent(orgId)}:${encodeURIComponent(userId)}:`
            ) ||
            !draft ||
            draft.expires < Date.now()
          )
            localStorage.removeItem(stored)
        } catch {
          localStorage.removeItem(stored)
        }
      }
    const draft = JSON.parse(
      localStorage.getItem(key) ?? 'null'
    ) as Draft | null
    if (
      draft &&
      draft.expires > Date.now() &&
      typeof draft.body === 'string' &&
      typeof draft.rich === 'boolean' &&
      typeof draft.requestId === 'string' &&
      draft.value &&
      ['markdown', 'richdoc'].includes(draft.value.contentFormat)
    )
      return draft
  } catch {
    /* Storage may be unavailable. */
  }
  return empty
}

export function PostComposer({
  orgId,
  userId,
  projectId,
  parent,
  members,
  onClose,
  onSuccess,
}: {
  orgId: string
  userId: string
  projectId: string
  parent?: { id: string; author: string; body: string }
  members: readonly MentionMember[]
  onClose: () => void
  onSuccess: (id: string) => Promise<void>
}) {
  const key = `${prefix}${encodeURIComponent(orgId)}:${encodeURIComponent(userId)}:${encodeURIComponent(projectId)}:${parent ? encodeURIComponent(parent.id) : 'root'}`
  const [restored] = useState(() => restoreDraft(key, orgId, userId))
  const [body, setBody] = useState(restored.body)
  const [rich, setRich] = useState(restored.rich)
  const [value, setValue] = useState<RichDocFieldValue>(restored.value)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(restored.requestId)
  const submitting = useRef(false)
  const trigger = useRef<HTMLElement | null>(
    typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  )
  useEffect(() => {
    const previous = trigger.current
    return () => {
      previous?.focus()
    }
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          body,
          rich,
          value,
          requestId: requestId.current,
          expires: Date.now() + expiry,
        })
      )
    } catch {
      /* Draft persistence is best effort. */
    }
  }, [body, rich, value, key])
  const canSubmit = rich ? !richDocFieldIsEmpty(value) : !!body.trim()
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!canSubmit || submitting.current) return
    submitting.current = true
    setPending(true)
    setError('')
    const content =
      rich && value.contentFormat === 'richdoc'
        ? { contentFormat: 'richdoc' as const, content: value.content }
        : {
            body: (rich && value.contentFormat === 'markdown'
              ? value.body
              : body
            ).trim(),
          }
    if (content.body !== undefined && content.body.length > 20000) {
      setError('Use 20,000 characters or fewer.')
      setPending(false)
      submitting.current = false
      return
    }
    try {
      const result = parent
        ? await discussionsClient.reply(projectId, parent.id, {
            ...content,
            requestId: requestId.current,
          })
        : await discussionsClient.create(projectId, {
            body: content.body ?? body,
            requestId: requestId.current,
          })
      if (result.error || !result.data) {
        setError(result.error?.message ?? 'The post could not be created.')
        return
      }
      try {
        localStorage.removeItem(key)
      } catch {
        /* Storage unavailable. */
      }
      await onSuccess(result.data.id)
      onClose()
    } catch {
      setError('Could not connect. Your draft is saved; try again.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }
  function changed(next: string) {
    setBody(next)
    requestId.current = crypto.randomUUID()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        finalFocus={trigger}
        className="max-h-[85dvh] overflow-y-auto max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-xl"
      >
        <DialogTitle className="pr-12">
          {parent ? `Replying to ${parent.author}` : 'New post'}
        </DialogTitle>
        <DialogDescription
          className={parent ? 'text-fg-muted line-clamp-2 text-sm' : 'sr-only'}
        >
          {parent
            ? parent.body
            : 'Share a post with your project. Type @ to mention a team member.'}
        </DialogDescription>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label htmlFor="post-body" className="sr-only">
            {parent ? 'Write a reply' : 'Write a post'}
          </label>
          {rich ? (
            <RichDocField
              id="post-body"
              label="Reply"
              profile="comment"
              initialFormat={value.contentFormat}
              markdown={value.contentFormat === 'markdown' ? value.body : body}
              {...(value.contentFormat === 'richdoc'
                ? { richdoc: value.content }
                : {})}
              disabled={pending}
              rows={6}
              members={members}
              onChange={(next) => {
                setValue(next)
                requestId.current = crypto.randomUUID()
              }}
            />
          ) : (
            <MentionInput
              id="post-body"
              name="body"
              value={body}
              onValueChange={changed}
              members={members}
              placeholder={parent ? 'Write a reply…' : 'Write a post…'}
              disabled={pending}
            />
          )}
          <div className="text-fg-muted flex items-center gap-2 text-sm">
            <span>@ Mention</span>
            {parent ? (
              <ProjectsButton
                type="button"
                variant="ghost"
                disabled={
                  pending || (rich && value.contentFormat === 'richdoc')
                }
                onClick={() => {
                  if (!rich) setValue({ contentFormat: 'markdown', body })
                  else if (value.contentFormat === 'markdown')
                    setBody(value.body)
                  setRich(!rich)
                }}
              >
                {rich ? 'Use Markdown' : 'Use rich editor'}
              </ProjectsButton>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="text-bad text-sm">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <ProjectsButton
              className="min-h-11"
              type="submit"
              disabled={pending || !canSubmit}
            >
              {pending ? 'Posting…' : parent ? 'Reply' : 'Post'}
            </ProjectsButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
