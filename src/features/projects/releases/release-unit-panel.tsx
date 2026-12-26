'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { Release, ReleaseUnitStatus } from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/design-system/overlays/dialog'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'

import { readApiJson } from './release-helpers.js'
import { Spinner } from '@/components/ui/components/spinner'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Unit = { id: string; name: string }

const changesLabel = (count: number) =>
  `${count} ${count === 1 ? 'change' : 'changes'} not released yet`

/**
 * What waits for the next release of one unit, and the way to prepare it. The
 * releases themselves are in the list below.
 */
export function ReleaseUnitPanel({
  projectId,
  units,
  initialStatus,
  canManageReleases,
}: {
  projectId: string
  units: readonly [Unit, ...Unit[]]
  /** The first unit's status; null when it could not be read. */
  initialStatus: ReleaseUnitStatus | null
  canManageReleases: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [unit, setUnit] = useState(units[0])
  const [status, setStatus] = useState(initialStatus)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(
    initialStatus ? null : 'Could not load release unit status.'
  )
  const [prepareOpen, setPrepareOpen] = useState(false)
  const [version, setVersion] = useState('')
  const [channel, setChannel] = useState<'none' | 'alpha' | 'beta'>('none')
  const [preparing, setPreparing] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)

  const unitPath = `/projects/${encodeURIComponent(projectId)}/release-units/${encodeURIComponent(unit.id)}`
  const pending = status?.pending ?? []

  async function selectUnit(id: string) {
    const next = units.find((candidate) => candidate.id === id)
    if (!next) return
    setUnit(next)
    setStatus(null)
    setLoadError(null)
    setLoading(true)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/release-units/${encodeURIComponent(id)}/status`
      )
      const payload = await readApiJson<{
        data?: ReleaseUnitStatus
        error?: string
      }>(response)
      if (response.ok && payload?.data) setStatus(payload.data)
      else setLoadError(payload?.error ?? 'Could not load unit status.')
    } catch {
      setLoadError('Could not load release unit status.')
    } finally {
      setLoading(false)
    }
  }

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPreparing(true)
    setPrepareError(null)
    try {
      const response = await fetch(`/api${unitPath}/releases/prepare`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(channel !== 'none' ? { pre: channel } : {}),
          ...(version.trim() ? { version: version.trim() } : {}),
        }),
      })
      const payload = await readApiJson<{ data?: Release; error?: string }>(
        response
      )
      if (!response.ok || !payload?.data) {
        setPrepareError(payload?.error ?? 'Could not prepare release.')
        return
      }
      setPrepareOpen(false)
      unsaved.markClean()
      router.refresh()
    } catch {
      setPrepareError('Could not prepare release.')
    } finally {
      setPreparing(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle>Next release</CardTitle>
          {units.length > 1 ? (
            <NativeSelect
              aria-label="Release unit"
              value={unit.id}
              onChange={(event) => void selectUnit(event.target.value)}
              disabled={loading}
            >
              {units.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <span className="text-fg-muted text-small">{unit.name}</span>
          )}
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/releases/units/${encodeURIComponent(unit.id)}`}
            className="text-small text-fg-body hover:text-fg underline underline-offset-4"
          >
            Unit overview
          </Link>
        </div>
        {canManageReleases ? (
          <Dialog
            open={prepareOpen}
            onOpenChange={(open) => {
              if (!open)
                return unsaved.requestLeave(() => setPrepareOpen(false))
              setPrepareOpen(true)
              setPrepareError(null)
              setVersion(status?.proposedVersion ?? '')
            }}
          >
            <DialogTrigger render={<Button size="sm" disabled={loading} />}>
              Prepare release
            </DialogTrigger>
            <DialogContent>
              <form
                {...unsaved.formProps}
                onSubmit={prepare}
                className="space-y-4"
              >
                {unsaved.prompt}
                <DialogHeader>
                  <DialogTitle>
                    {`Prepare ${unit.name} ${status?.proposedVersion ?? ''}`.trim()}
                  </DialogTitle>
                  <DialogDescription>
                    {changesLabel(pending.length)}
                  </DialogDescription>
                </DialogHeader>
                {prepareError ? (
                  <Callout tone="negative" role="alert">
                    {prepareError}
                  </Callout>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="prepare-release-version">Version</Label>
                  <Input
                    id="prepare-release-version"
                    value={version}
                    onChange={(event) => setVersion(event.target.value)}
                    placeholder="0.1.0"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="prepare-release-channel">Channel</Label>
                  <NativeSelect
                    id="prepare-release-channel"
                    value={channel}
                    onChange={(event) =>
                      setChannel(event.target.value as typeof channel)
                    }
                  >
                    <option value="none">Stable</option>
                    <option value="alpha">Alpha</option>
                    <option value="beta">Beta</option>
                  </NativeSelect>
                </div>
                <DialogFooter>
                  <DialogClose
                    render={<Button type="button" variant="secondary" />}
                  >
                    Cancel
                  </DialogClose>
                  <Button type="submit" loading={preparing}>
                    Prepare release
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </CardHeader>
      <CardContent className="px-0">
        {loadError ? (
          <div className="px-card">
            <Callout tone="negative" role="alert">
              {loadError}
            </Callout>
          </div>
        ) : loading ? (
          <p className="text-fg-muted text-small px-card">
            <Spinner aria-label="Loading changes" />
          </p>
        ) : pending.length === 0 ? (
          <p className="text-fg-muted text-small px-card">
            Every change of this unit is released.
          </p>
        ) : (
          <>
            <CardDescription className="px-card pb-1">
              {changesLabel(pending.length)}
            </CardDescription>
            <ul className="divide-divider divide-y">
              {pending.map((entry) => (
                <li
                  key={entry.id}
                  className="px-card flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <span className="text-fg min-w-0">{entry.summary}</span>
                  <span className="flex items-center gap-2">
                    {entry.breaking ? (
                      <Badge tone="negative">Breaking</Badge>
                    ) : null}
                    <span className="text-fg-muted text-caption">
                      {entry.category}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}
