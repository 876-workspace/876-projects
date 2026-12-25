'use client'

import { useEffect, useState } from 'react'
import type { Release, ReleaseDetail } from '@876/projects/contracts'

import { ReleaseCompareDrawer } from './release-compare-drawer.js'
import {
  buildReleaseCompareData,
  readApiJson,
  type ReleaseCompareData,
} from './release-helpers.js'

async function loadDetail({ projectId, id }: Release) {
  const response = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(id)}?detail=1`
  )
  const payload = await readApiJson<{ data?: ReleaseDetail }>(response)
  if (!response.ok || !payload?.data) throw new Error('Release unavailable')
  return payload.data
}

/** What changed between two releases of one unit, from the older one on. */
export function ReleaseCompare({
  releases,
  unitName,
  onClose,
}: {
  releases: readonly Release[]
  unitName: string
  onClose: () => void
}) {
  const [data, setData] = useState<ReleaseCompareData | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    const [from, to] = [...releases].sort((a, b) => a.createdAt - b.createdAt)
    Promise.all([loadDetail(from!), loadDetail(to!)]).then(
      ([older, newer]) => {
        if (current) setData(buildReleaseCompareData(unitName, older, newer))
      },
      () => {
        if (current) setError('The releases could not be compared.')
      }
    )
    return () => {
      current = false
    }
  }, [releases, unitName])
  return (
    <ReleaseCompareDrawer
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      loading={!data && !error}
      error={error}
      data={data}
    />
  )
}
