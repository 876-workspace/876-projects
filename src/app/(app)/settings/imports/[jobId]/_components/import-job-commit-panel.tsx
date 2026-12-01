'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { importJobsClient } from '@/lib/client'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type Props = {
  jobId: string
  status: string
  failureCount: number
}

export function ImportJobCommitPanel({ jobId, status, failureCount }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [committed, setCommitted] = useState(false)

  const committable = status === 'preview' || status === 'partial'

  async function onCommit() {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await importJobsClient.commit(jobId)
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/import-commit-failed',
        message: result.error?.message ?? 'The import could not be committed.',
      })
      return
    }
    setCommitted(true)
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Commit
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {failureCount > 0 ? (
          <p className="text-fg-muted text-small">
            {failureCount} {failureCount === 1 ? 'row has' : 'rows have'} errors
            and will be skipped. Committing is idempotent per job and row.
          </p>
        ) : (
          <p className="text-fg-muted text-small">
            Committing writes the previewed rows. Committing is idempotent per
            job and row.
          </p>
        )}
        {error ? (
          <Callout tone="negative" role="alert" label="Import not committed">
            {error.message}
          </Callout>
        ) : null}
        {committed ? (
          <p role="status" className="text-good text-small font-medium">
            Import committed.
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            disabled={pending || !committable}
            onClick={() => void onCommit()}
          >
            {pending ? 'Committing…' : 'Commit import'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
