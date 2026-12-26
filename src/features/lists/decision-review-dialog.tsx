'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { Callout } from '@/design-system/data/callout'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { ActionButton } from '@/design-system/primitives/action-button'
import { deliveryClient } from '@/lib/client/delivery'

/** Accepts or rejects one proposed decision, with an optional note. */
export function DecisionReviewDialog({
  decision,
  href,
  onClose,
}: {
  decision: { id: string; title: string }
  href: string
  onClose: () => void
}) {
  const router = useRouter()
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(status: 'accepted' | 'rejected') {
    setPending(true)
    setError(null)
    const result = await deliveryClient.reviewDecision(decision.id, {
      status,
      ...(note.trim() ? { note: note.trim() } : {}),
    })
    setPending(false)
    if (result.error) {
      setError(result.error.message)
      return
    }
    onClose()
    router.refresh()
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review decision</DialogTitle>
          <DialogDescription>
            <Link href={href} className="underline underline-offset-4">
              {decision.title}
            </Link>
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Callout
            tone="negative"
            role="alert"
            label="The decision was not updated"
          >
            {error}
          </Callout>
        ) : null}
        <div className="flex flex-col gap-2">
          <Label htmlFor="decision-note">Note (optional)</Label>
          <Textarea
            id="decision-note"
            value={note}
            maxLength={500}
            rows={3}
            disabled={pending}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <DialogFooter>
          <ActionButton
            variant="outline"
            busy={pending}
            onClick={() => void decide('rejected')}
          >
            Reject
          </ActionButton>
          <ActionButton busy={pending} onClick={() => void decide('accepted')}>
            Accept
          </ActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
