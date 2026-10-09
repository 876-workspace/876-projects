'use client'

import { useState, type FormEvent } from 'react'
import type { AgentTranscriptSearchResponse } from '@876/projects/contracts'

import { deliveryClient } from '@/lib/client/delivery'

export function TranscriptSearch({
  runId,
  transcriptId,
}: {
  runId: string
  transcriptId: string
}) {
  const [result, setResult] = useState<AgentTranscriptSearchResponse | null>(null)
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
      <summary className="cursor-pointer text-sm underline underline-offset-4">
        Search transcript
      </summary>
      <form
        onSubmit={search}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <label className="sr-only" htmlFor={`search-${transcriptId}`}>
          Search transcript
        </label>
        <input
          id={`search-${transcriptId}`}
          name="query"
          maxLength={200}
          required
          className="min-w-48 rounded-md border bg-background px-3 py-2 text-sm"
          placeholder="Search messages"
        />
        <button
          className="rounded-md border px-3 py-2 text-sm"
          type="submit"
          disabled={pending}
        >
          {pending ? 'Searching…' : 'Search'}
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="text-muted-foreground text-xs">
            {result.results.length} matching messages (maximum 20)
          </p>
          {result.results.length ? (
            <ol className="space-y-2">
              {result.results.map((item) => (
                <li
                  key={item.messageIndex}
                  className="rounded-md bg-muted/50 p-3 text-sm"
                >
                  <p className="text-muted-foreground mb-1 text-xs">
                    Message {item.messageIndex}
                    {item.timestamp !== null
                      ? ` · ${new Date(item.timestamp * 1000).toLocaleString()}`
                      : ''}
                    {item.speaker ? ` · ${item.speaker}` : ''}
                  </p>
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans">
                    {item.excerpt}
                  </pre>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">No matches.</p>
          )}
        </div>
      ) : null}
    </details>
  )
}
