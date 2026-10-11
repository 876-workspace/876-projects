'use client'

import { useState, type FormEvent } from 'react'
import type { AgentTranscriptSearchResponse } from '@876/projects/contracts'

import { deliveryClient } from '@/lib/client/delivery'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

export function TranscriptSearch({
  runId,
  transcriptId,
}: {
  runId: string
  transcriptId: string
}) {
  const [result, setResult] = useState<AgentTranscriptSearchResponse | null>(
    null
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const query = String(formData.get('query') ?? '').trim()
    if (!query) return
    setPending(true)
    setError(null)
    const response = await deliveryClient.searchTranscript(
      runId,
      transcriptId,
      query
    )
    setPending(false)
    if (response.error || !response.data) {
      setError(response.error?.message ?? 'Transcript search failed.')
      setResult(null)
      return
    }
    setResult(response.data)
  }

  return (
    <details className="w-full">
      <summary className="text-fg cursor-pointer text-[12.5px] underline underline-offset-4">
        Search transcript
      </summary>
      <form
        onSubmit={search}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <label className="sr-only" htmlFor={`search-${transcriptId}`}>
          Search transcript
        </label>
        <ProjectsInput
          id={`search-${transcriptId}`}
          name="query"
          maxLength={200}
          required
          placeholder="Search messages"
          className="min-w-48"
        />
        <ProjectsButton type="submit" variant="secondary" disabled={pending}>
          {pending ? 'Searching…' : 'Search'}
        </ProjectsButton>
      </form>
      {error ? (
        <p role="alert" className="text-bad mt-2 text-[12.5px]">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="text-fg-muted text-[11.5px]">
            {result.results.length} matching messages (maximum 20)
          </p>
          {result.results.length ? (
            <ol className="space-y-2">
              {result.results.map((item) => (
                <li
                  key={item.messageIndex}
                  className="bg-surface-2 rounded-md p-3 text-[12.5px]"
                >
                  <p className="text-fg-muted mb-1 text-[11.5px]">
                    Message {item.messageIndex}
                    {item.timestamp !== null
                      ? ` · ${new Date(item.timestamp * 1000).toLocaleString()}`
                      : ''}
                    {item.speaker ? ` · ${item.speaker}` : ''}
                  </p>
                  <pre className="text-fg max-h-40 overflow-auto font-sans break-words whitespace-pre-wrap">
                    {item.excerpt}
                  </pre>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-fg-muted text-[12.5px]">No matches.</p>
          )}
        </div>
      ) : null}
    </details>
  )
}
