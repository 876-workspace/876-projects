'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Initiative } from '@876/projects/contracts'

import { request } from '@/lib/client/request'

import type { InitiativeFields } from './initiative-input'

export const REVISION_CONFLICT = 'projects/initiative-revision-conflict'

/**
 * Optimistic-concurrency save for one Initiative.
 *
 * `edits` holds only what the person changed and has not yet saved, so a 409
 * never discards it: the draft stays on screen, the conflict is shown, and the
 * person chooses to reload the latest and re-apply their edits on top.
 */
export function useInitiativeSave(initiative: Initiative) {
  const router = useRouter()
  const [latest, setLatest] = useState(initiative)
  const [edits, setEdits] = useState<InitiativeFields>({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)

  // The newer of what the server rendered and what the last save returned.
  const base = initiative.revision >= latest.revision ? initiative : latest

  async function save(patch: InitiativeFields): Promise<boolean> {
    if (pending) return false
    setPending(true)
    setError(null)
    const result = await request<Initiative>(
      `/api/initiatives/${encodeURIComponent(base.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, expectedRevision: base.revision }),
      }
    )
    setPending(false)
    if (result.error || !result.data) {
      if (result.error?.code === REVISION_CONFLICT) {
        setConflict(true)
        setEdits((current) => ({ ...current, ...patch }))
      } else {
        setError(result.error?.message ?? 'The change could not be saved.')
        setEdits((current) => ({ ...current, ...patch }))
      }
      return false
    }
    setLatest(result.data)
    setConflict(false)
    setEdits((current) => {
      const next = { ...current } as Record<string, unknown>
      for (const key of Object.keys(patch)) delete next[key]
      return next as InitiativeFields
    })
    router.refresh()
    return true
  }

  return {
    base,
    edits,
    setEdits,
    pending,
    error,
    conflict,
    save,
    reload: () => router.refresh(),
    discard: () => {
      setEdits({})
      setConflict(false)
      setError(null)
      router.refresh()
    },
  }
}
