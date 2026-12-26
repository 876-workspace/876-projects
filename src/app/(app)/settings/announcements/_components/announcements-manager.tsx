'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  createWorkspaceAnnouncementSchema,
  workspaceAnnouncementToneSchema,
  type WorkspaceAnnouncement,
} from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Textarea } from '@/design-system/forms/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/design-system/overlays/alert-dialog'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function epochSeconds(input: string) {
  return input ? Math.floor(new Date(input).getTime() / 1000) : undefined
}

function formatUtc(timestamp: number) {
  return (
    new Date(timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ') +
    ' UTC'
  )
}

function status(row: WorkspaceAnnouncement, now: number) {
  if (row.withdrawnAt != null) return 'Withdrawn'
  if (row.endsAt != null && row.endsAt <= now) return 'Expired'
  return row.startsAt > now ? 'Scheduled' : 'Showing in Projects'
}

export function AnnouncementsManager({
  initial,
  checkedAt,
}: {
  initial: WorkspaceAnnouncement[]
  checkedAt: number
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const id = useId()
  const lock = useRef(false)
  const [rows, setRows] = useState(initial)
  const [now, setNow] = useState(checkedAt)
  const [pending, setPending] = useState(false)
  const [withdraw, setWithdraw] = useState<WorkspaceAnnouncement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function save(method: 'POST' | 'PATCH', data: object) {
    if (lock.current) return false
    lock.current = true
    setPending(true)
    setError(null)
    setNotice(null)
    try {
      const result = await request<WorkspaceAnnouncement>(
        '/api/workspace-announcements',
        {
          method,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'No announcement was returned. Try again.'
        )
        return false
      }
      const saved = result.data
      const current = Math.floor(Date.now() / 1000)
      setRows((items) =>
        [saved, ...items.filter((item) => item.id !== saved.id)].sort(
          (first, second) =>
            second.startsAt - first.startsAt ||
            second.id.localeCompare(first.id)
        )
      )
      setNow(current)
      setWithdraw(null)
      setNotice(
        method === 'PATCH'
          ? 'Announcement withdrawn.'
          : saved.startsAt > current
            ? 'Announcement scheduled.'
            : 'Announcement published.'
      )
      unsaved.markClean()
      router.refresh()
      return true
    } catch {
      setError('The announcement could not be saved. Try again.')
      return false
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const title = String(data.get('title') ?? '').trim()
    const parsed = createWorkspaceAnnouncementSchema.safeParse({
      title: title || undefined,
      message: data.get('message'),
      tone: data.get('tone'),
      startsAt: epochSeconds(String(data.get('startsAt') ?? '')),
      endsAt: epochSeconds(String(data.get('endsAt') ?? '')),
      dismissible: data.get('dismissible') === 'on',
    })
    if (!parsed.success) {
      setError('Enter a short, single-line message and valid schedule.')
      return
    }
    if (await save('POST', parsed.data)) form.reset()
  }

  return (
    <div className="flex flex-col gap-4">
      {notice ? (
        <p role="status" className="text-small text-good">
          {notice}
        </p>
      ) : null}
      {error && !withdraw ? (
        <Callout tone="negative" role="alert" label="Announcement not saved">
          {error}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            New announcement
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            {...unsaved.formProps}
            className="flex flex-col gap-3"
            onSubmit={submit}
            aria-label="New announcement"
          >
            {unsaved.prompt}
            <label htmlFor={id + '-title'}>Title (optional)</label>
            <Input
              id={id + '-title'}
              name="title"
              maxLength={80}
              disabled={pending}
            />
            <label htmlFor={id + '-message'}>Message</label>
            <Textarea
              id={id + '-message'}
              name="message"
              maxLength={240}
              required
              disabled={pending}
            />
            <label htmlFor={id + '-tone'}>Tone</label>
            <NativeSelect
              id={id + '-tone'}
              name="tone"
              defaultValue="info"
              disabled={pending}
            >
              {workspaceAnnouncementToneSchema.options.map((tone) => (
                <option value={tone} key={tone}>
                  {tone.charAt(0).toUpperCase() + tone.slice(1)}
                </option>
              ))}
            </NativeSelect>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor={id + '-start'}>Start (optional)</label>
                <Input
                  id={id + '-start'}
                  name="startsAt"
                  type="datetime-local"
                  disabled={pending}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={id + '-end'}>End (optional)</label>
                <Input
                  id={id + '-end'}
                  name="endsAt"
                  type="datetime-local"
                  disabled={pending}
                />
              </div>
            </div>
            <p className="text-caption text-fg-muted">
              Times use this device’s time zone. Leave Start blank to publish
              now.
            </p>
            <label className="flex gap-2">
              <input
                name="dismissible"
                type="checkbox"
                defaultChecked
                disabled={pending}
              />
              Allow members to dismiss
            </label>
            <div>
              <ActionButton busy={pending} type="submit">
                Publish or schedule
              </ActionButton>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Recent announcements
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-caption text-fg-muted">No announcements yet.</p>
          ) : (
            <ul className="divide-line divide-y">
              {rows.map((row) => (
                <li
                  className="flex flex-wrap items-start justify-between gap-2 py-3"
                  key={row.id}
                >
                  <div>
                    <p>{row.title ?? row.message}</p>
                    {row.title ? (
                      <p className="text-small text-fg-muted">{row.message}</p>
                    ) : null}
                    <p className="text-small text-fg-muted">
                      {status(row, now)} · {formatUtc(row.startsAt)}
                      {row.endsAt ? ' to ' + formatUtc(row.endsAt) : ''}
                    </p>
                  </div>
                  {row.withdrawnAt == null &&
                  (row.endsAt == null || row.endsAt > now) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => {
                        setError(null)
                        setWithdraw(row)
                      }}
                    >
                      Withdraw
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <AlertDialog
        open={withdraw !== null}
        onOpenChange={(value) => {
          if (!value && !lock.current) {
            setWithdraw(null)
            setError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw this announcement?</AlertDialogTitle>
            <AlertDialogDescription>
              It will no longer appear to workspace members. Its record will
              remain in Settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Announcement not withdrawn"
            >
              {error}
            </Callout>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              loading={pending}
              onClick={() => {
                if (withdraw) void save('PATCH', { id: withdraw.id })
              }}
            >
              Withdraw announcement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
