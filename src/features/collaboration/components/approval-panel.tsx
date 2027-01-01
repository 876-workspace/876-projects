'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DeliveryApproval, DeliveryApprovalState } from '@876/projects'
import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { Callout } from '@/design-system/data/callout'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { Checkbox } from '@/design-system/forms/checkbox'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { formatDate } from '@/features/projects/format-date'
import { approvalsClient, type ApprovalTarget } from '@/lib/client/approvals'

const COVERS = [
  ['decisions', 'Decisions', 'The agreed Decisions below are accepted now.'],
  ['merges', 'Merges', 'Agents may merge the pull requests of this work.'],
  ['deploy', 'Deploy', 'Agents may deploy this work.'],
] as const

type Covers = DeliveryApproval['covers']

function coveredText(approval: DeliveryApproval) {
  return COVERS.filter(([key]) => approval.covers[key])
    .map(([key, label]) =>
      key === 'decisions'
        ? `${label} (${approval.decisions.length} accepted)`
        : label
    )
    .join(', ')
}

function DecisionList({
  title,
  items,
}: {
  title: string
  items: DeliveryApprovalState['pending']
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-fg-muted text-caption font-medium">{title}</p>
      <ul className="text-small flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id} className="break-words">
            {item.displayId ?? item.id} {item.title}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ApprovalPanel({
  target,
  state,
  canEdit,
}: {
  target: ApprovalTarget
  state: DeliveryApprovalState
  canEdit: boolean
}) {
  const router = useRouter()
  const formId = useId()
  const noteId = useId()
  const noun = 'planId' in target ? 'plan' : 'goal'
  const { active, pending, open, ended, newSinceApproval } = state
  const [dialog, setDialog] = useState<'approve' | 'withdraw' | null>(null)
  const [covers, setCovers] = useState<Covers>({
    decisions: true,
    merges: false,
    deploy: false,
  })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function openApprove() {
    setCovers(
      active?.covers ?? { decisions: true, merges: false, deploy: false }
    )
    setNote(active?.via === 'web' ? (active.statement ?? '') : '')
    setError(null)
    setDialog('approve')
  }

  async function finish(result: { error: { message: string } | null }) {
    setBusy(false)
    if (result.error) return setError(result.error.message)
    setDialog(null)
    router.refresh()
  }

  async function approve(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    await finish(
      await approvalsClient.record(target, {
        covers,
        ...(note.trim() ? { statement: note.trim() } : {}),
      })
    )
  }

  async function withdraw() {
    if (!active) return
    setBusy(true)
    await finish(await approvalsClient.withdraw(active.id))
  }

  if (!active && (ended || !canEdit)) return null

  return (
    <section
      aria-label="Approval"
      className="text-small flex min-w-0 flex-col gap-3"
    >
      {active ? (
        <>
          <h2 className="text-fg font-medium">Approval</h2>
          <FactList>
            <FactRow
              label="Approved by"
              value={active.approvedByName ?? active.approvedByUserId}
            />
            <FactRow label="On" value={formatDate(active.createdAt)} />
            <FactRow
              label="How"
              value={active.via === 'chat' ? 'In chat' : 'In the web app'}
            />
            <FactRow label="Covers" value={coveredText(active)} />
            <FactRow label="New since then" value={newSinceApproval} />
          </FactList>
          {active.via === 'chat' ? (
            <p className="text-fg-muted break-words">
              Approved in chat, recorded by{' '}
              <Link
                className="underline underline-offset-4"
                href={`/agents/${encodeURIComponent(active.recordedByExecutionId!)}`}
              >
                {active.recordedByExecutionId}
              </Link>
              : “{active.statement}”
            </p>
          ) : active.statement ? (
            <p className="text-fg-muted break-words">{active.statement}</p>
          ) : null}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={openApprove}>
                Change
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setError(null)
                  setDialog('withdraw')
                }}
              >
                Withdraw
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <div>
          <Button variant="outline" size="sm" onClick={openApprove}>
            Approve {noun}
          </Button>
        </div>
      )}

      <Overlay
        id="delivery.approve"
        intent="form"
        open={dialog === 'approve'}
        onOpenChange={(next) => setDialog(next ? 'approve' : null)}
        title={`Approve ${noun}`}
        size="md"
        submit={{
          label: busy ? 'Approving…' : 'Approve',
          form: formId,
          pending: busy,
          disabled: !covers.decisions && !covers.merges && !covers.deploy,
        }}
      >
        <form
          id={formId}
          onSubmit={(event) => void approve(event)}
          className="flex min-w-0 flex-col gap-4"
        >
          {error ? (
            <Callout tone="negative" role="alert" label="Nothing was approved">
              {error}
            </Callout>
          ) : null}
          <fieldset disabled={busy} className="flex flex-col gap-3">
            <legend className="sr-only">What you approve</legend>
            {COVERS.map(([key, label, sentence]) => (
              <label key={key} className="flex items-start gap-3">
                <Checkbox
                  checked={covers[key]}
                  onCheckedChange={(next) =>
                    setCovers((now) => ({ ...now, [key]: next === true }))
                  }
                />
                <span className="flex flex-col">
                  <span className="text-fg font-medium">{label}</span>
                  <span className="text-fg-muted">{sentence}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-1">
            <Label htmlFor={noteId}>Note (optional)</Label>
            <Textarea
              id={noteId}
              value={note}
              maxLength={500}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          {covers.decisions ? (
            pending.length ? (
              <DecisionList title="Will be accepted" items={pending} />
            ) : (
              <p className="text-fg-muted">
                No agreed Decision is waiting to be accepted.
              </p>
            )
          ) : null}
          {open.length ? (
            <DecisionList title="Open questions, not included" items={open} />
          ) : null}
        </form>
      </Overlay>

      <Overlay
        id="delivery.withdraw-approval"
        intent="confirm"
        open={dialog === 'withdraw'}
        onOpenChange={(next) => setDialog(next ? 'withdraw' : null)}
        title="Withdraw this approval?"
        description="Accepted Decisions stay accepted. Decisions added later stay proposed."
        submit={{
          label: busy ? 'Withdrawing…' : 'Withdraw',
          pending: busy,
          onSelect: () => void withdraw(),
        }}
      >
        {error ? (
          <Callout tone="negative" role="alert" label="Nothing was withdrawn">
            {error}
          </Callout>
        ) : null}
      </Overlay>
    </section>
  )
}
