'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import type { ImportJob } from '@876/projects/integration'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

import { importJobsClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

function formatResume(pausedUntil: number | null | undefined): string {
  if (!pausedUntil) return 'shortly'
  return new Date(pausedUntil * 1000).toLocaleTimeString()
}

/** Starts a read-only Linear API import and follows its fetch progress. */
export function LinearApiImportForm() {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [tokenType, setTokenType] = useState<'api-key' | 'oauth'>('api-key')
  const [slug, setSlug] = useState('')
  const [projectId, setProjectId] = useState('')
  const [pending, setPending] = useState(false)
  const [job, setJob] = useState<ImportJob | null>(null)
  const [error, setError] = useState<ClientAppError | null>(null)
  const advancing = useRef(false)

  const accept = useCallback(
    (next: ImportJob) => {
      setJob(next)
      if (next.fetchStatus === 'complete')
        router.push(`/settings/imports/${encodeURIComponent(next.id)}`)
    },
    [router]
  )

  const advance = useCallback(
    async (id: string) => {
      if (advancing.current) return
      advancing.current = true
      setPending(true)
      setError(null)
      const result = await importJobsClient.resumeLinear(id)
      advancing.current = false
      setPending(false)
      if (result.error || !result.data) {
        setError({
          code: result.error?.code ?? 'projects/import-resume-failed',
          message: result.error?.message ?? 'The import could not be resumed.',
        })
        return
      }
      accept(result.data)
    },
    [accept]
  )

  // The API fetches a bounded number of pages per call, so keep going.
  const jobId = job?.id
  const fetchStatus = job?.fetchStatus
  const rowCount = job?.rowCount
  useEffect(() => {
    if (jobId && fetchStatus === 'fetching' && !error) void advance(jobId)
  }, [jobId, fetchStatus, rowCount, error, advance])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (token.trim() === '') {
      setError({
        code: 'projects/invalid-import-upload',
        message: 'Enter a Linear API key or OAuth token.',
      })
      return
    }
    setPending(true)
    setError(null)
    const result = await importJobsClient.startLinear({
      token: token.trim(),
      tokenType,
      ...(slug.trim() === '' ? {} : { linearWorkspaceSlug: slug.trim() }),
      ...(projectId.trim() === '' ? {} : { projectId: projectId.trim() }),
    })
    setPending(false)
    setToken('')
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/import-create-failed',
        message: result.error?.message ?? 'The import could not be started.',
      })
      return
    }
    accept(result.data)
  }

  if (job) {
    const paused = job.fetchStatus === 'paused'
    const failed = job.fetchStatus === 'failed'
    return (
      <div className="flex flex-col gap-4">
        {error ? (
          <ProjectsNotice title="Import problem" description={error.message} />
        ) : null}
        {failed ? (
          <ProjectsNotice
            title="Linear import failed"
            description="Linear rejected the token or could not be reached. Start again with a valid token."
          />
        ) : null}
        <p role="status" className="text-small">
          {failed
            ? `Stopped after ${job.rowCount} issues.`
            : paused
              ? `Paused by Linear rate limits until ${formatResume(job.pausedUntil)}. ${job.rowCount} issues fetched so far.`
              : job.fetchStatus === 'complete'
                ? `Fetched ${job.rowCount} issues. Opening the preview…`
                : `Fetching from Linear… ${job.rowCount} issues so far.`}
        </p>
        <div className="flex gap-2">
          {paused || (error && !failed) ? (
            <ProjectsButton
              type="button"
              disabled={pending}
              onClick={() => void advance(job.id)}
            >
              {pending ? 'Resuming…' : 'Resume'}
            </ProjectsButton>
          ) : null}
          {failed ? (
            <ProjectsButton
              type="button"
              variant="secondary"
              onClick={() => {
                setJob(null)
                setError(null)
              }}
            >
              Start over
            </ProjectsButton>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice title="Import not started" description={error.message} />
      ) : null}
      <div>
        <ProjectsFieldLabel htmlFor="linear-token">
          Linear token
        </ProjectsFieldLabel>
        <ProjectsInput
          id="linear-token"
          name="token"
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="Read-only API key or OAuth token"
        />
      </div>
      <div>
        <ProjectsFieldLabel htmlFor="linear-token-type">
          Token type
        </ProjectsFieldLabel>
        <ProjectsNativeSelect
          id="linear-token-type"
          value={tokenType}
          onChange={(event) =>
            setTokenType(event.target.value === 'oauth' ? 'oauth' : 'api-key')
          }
        >
          <option value="api-key">API key</option>
          <option value="oauth">OAuth</option>
        </ProjectsNativeSelect>
      </div>
      <div>
        <ProjectsFieldLabel htmlFor="linear-slug">
          Linear workspace slug (optional)
        </ProjectsFieldLabel>
        <ProjectsInput
          id="linear-slug"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          placeholder="acme, from linear.app/acme"
          autoComplete="off"
        />
      </div>
      <div>
        <ProjectsFieldLabel htmlFor="linear-project">
          Target project ID (optional)
        </ProjectsFieldLabel>
        <ProjectsInput
          id="linear-project"
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          placeholder="Leave empty to match by Linear project name"
          autoComplete="off"
        />
      </div>
      <div>
        <ProjectsButton type="submit" disabled={pending}>
          {pending ? 'Connecting…' : 'Fetch from Linear'}
        </ProjectsButton>
      </div>
    </form>
  )
}
