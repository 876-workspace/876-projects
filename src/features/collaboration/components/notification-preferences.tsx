'use client'

import { NOTIFICATION_KINDS, type NotificationKind } from '@876/projects'
import { useCallback, useEffect, useState } from 'react'
import { notificationPreferencesClient } from '@/lib/client/collaboration'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { Switch } from '@/design-system/forms/switch'
import { Spinner } from '@/components/ui/components/spinner'

export const NOTIFICATION_KIND_LABELS: Record<
  NotificationKind,
  { name: string; description: string }
> = {
  mention: {
    name: 'Mentions',
    description: 'Someone mentions you in a comment, update or post.',
  },
  'client-grant-invite': {
    name: 'Client access invitations',
    description: 'You are invited to a client portal.',
  },
  'code.review-requested': {
    name: 'Review requested',
    description: 'Your review is requested on a pull request.',
  },
  'code.changes-requested': {
    name: 'Changes requested',
    description: 'A reviewer requests changes on your pull request.',
  },
  'code.checks-failed': {
    name: 'Checks failed',
    description: 'Checks fail on your pull request.',
  },
  'code.merged': {
    name: 'Pull request merged',
    description: 'A pull request you follow is merged.',
  },
  'code.integration-disconnected': {
    name: 'Code integration disconnected',
    description: 'A connected code integration stops working.',
  },
  update_reminder: {
    name: 'Update reminders',
    description: 'A Status Update is due.',
  },
  github_sync_conflict: {
    name: 'GitHub sync conflicts',
    description: 'A GitHub issue sync needs your attention.',
  },
  automation: {
    name: 'Automation',
    description: 'An automation rule notifies you.',
  },
  triage: {
    name: 'Team triage',
    description: 'A new item needs triage, or a snoozed item is back.',
  },
  daily_review: {
    name: 'Daily review',
    description: 'One daily summary of behaviour changes and open questions.',
  },
  'agent.needs-input': {
    name: 'Agent needs input',
    description: 'An agent you started is waiting for your answer.',
  },
  'agent.needs-approval': {
    name: 'Agent needs approval',
    description: 'An agent you started is waiting for you to decide.',
  },
  'agent.failed': {
    name: 'Agent run failed',
    description: 'An agent you started stopped with an error or ran out of quota.',
  },
  'agent.stale': {
    name: 'Agent stopped responding',
    description: 'An agent you started has gone quiet without finishing.',
  },
  'agent.ready-for-review': {
    name: 'Agent work ready for review',
    description: 'An agent you started finished and closed the Issue.',
  },
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; enabled: Record<string, boolean> }

/**
 * One labelled switch per Inbox notification kind. Each change saves
 * immediately and rolls back with a message if the service rejects it.
 */
export function NotificationPreferences() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    const result = await notificationPreferencesClient.get()
    if (result.error || !result.data) {
      setState({
        status: 'error',
        message:
          result.error?.message ??
          'Notification preferences could not be loaded.',
      })
      return
    }
    setState({
      status: 'ready',
      enabled: Object.fromEntries(
        result.data.kinds.map((item) => [item.kind, item.enabled])
      ),
    })
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function change(kind: NotificationKind, enabled: boolean) {
    if (state.status !== 'ready' || saving) return
    const previous = state.enabled
    setState({ status: 'ready', enabled: { ...previous, [kind]: enabled } })
    setSaving(kind)
    setError(null)
    setSaved(null)
    const result = await notificationPreferencesClient.update({
      [kind]: enabled,
    })
    setSaving(null)
    if (result.error || !result.data) {
      setState({ status: 'ready', enabled: previous })
      setError(
        result.error?.message ?? 'Notification preferences could not be saved.'
      )
      return
    }
    setState({
      status: 'ready',
      enabled: Object.fromEntries(
        result.data.kinds.map((item) => [item.kind, item.enabled])
      ),
    })
    setSaved(`${NOTIFICATION_KIND_LABELS[kind].name} saved.`)
  }

  if (state.status === 'loading')
    return (
      <p className="text-fg-muted text-small">
        <Spinner aria-label="Loading notification preferences" />
      </p>
    )

  if (state.status === 'error')
    return (
      <div className="flex flex-col items-start gap-3">
        <Callout
          tone="negative"
          role="alert"
          label="Preferences could not be loaded"
        >
          {state.message}
        </Callout>
        <Button variant="secondary" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    )

  return (
    <section
      aria-label="Notification preferences"
      className="flex flex-col gap-3"
    >
      <ul className="divide-line divide-y">
        {NOTIFICATION_KINDS.map((kind) => {
          const label = NOTIFICATION_KIND_LABELS[kind]
          const enabled = state.enabled[kind] ?? true
          return (
            <li
              key={kind}
              className="flex items-center justify-between gap-4 py-3"
            >
              <div className="min-w-0">
                <p
                  id={`pref-${kind}`}
                  className="text-fg text-small font-medium"
                >
                  {label.name}
                </p>
                <p
                  id={`pref-${kind}-hint`}
                  className="text-fg-muted text-caption"
                >
                  {label.description}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-fg-muted text-caption w-6 text-right">
                  {enabled ? 'On' : 'Off'}
                </span>
                <Switch
                  checked={enabled}
                  disabled={saving !== null}
                  aria-labelledby={`pref-${kind}`}
                  aria-describedby={`pref-${kind}-hint`}
                  onCheckedChange={(next) => void change(kind, next)}
                />
              </div>
            </li>
          )
        })}
      </ul>
      {error ? (
        <p role="alert" className="text-bad text-small">
          {error}
        </p>
      ) : null}
      <p role="status" className="text-fg-muted text-caption">
        {saving ? <Spinner aria-label="Saving" /> : (saved ?? '')}
      </p>
    </section>
  )
}
