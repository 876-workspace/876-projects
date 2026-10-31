'use client'

import type { StatusUpdate } from '@876/projects/contracts'
import { useState } from 'react'

import { UpdatesPanel } from './updates-panel.js'

export function UpdatesTab({
  projectId,
  canEdit,
  updates,
  drafts,
  memberLabels,
  now,
}: {
  projectId: string
  canEdit: boolean
  updates: readonly StatusUpdate[]
  drafts: readonly StatusUpdate[]
  memberLabels: Readonly<Record<string, string>>
  now: number
}) {
  const [open, setOpen] = useState(false)
  return (
    <UpdatesPanel
      projectId={projectId}
      canEdit={canEdit}
      updates={updates}
      drafts={drafts}
      memberLabels={memberLabels}
      now={now}
      composerHealth={null}
      composerOpen={open}
      onComposerChange={setOpen}
    />
  )
}
