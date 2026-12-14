import { describe, expect, it } from 'vitest'
import type { WorkspaceAnnouncement } from '@876/projects/contracts'
import { toShellAnnouncements } from './workspace-announcement-region'

const row: WorkspaceAnnouncement = {
  object: 'projects.workspace-announcement',
  id: 'wsann_1',
  title: 'Workspace notice',
  message: 'Maintenance tonight',
  tone: 'warning',
  dismissible: false,
  startsAt: 10,
  endsAt: 100,
  withdrawnAt: null,
  createdAt: 1,
}

describe('Workspace notices in the signed-in shell', () => {
  it('offers only plain data to the shared announcement region', () => {
    expect(toShellAnnouncements([row], 20)).toEqual([
      {
        id: 'workspace:wsann_1',
        title: row.title,
        message: row.message,
        tone: 'warning',
        dismissible: false,
        priority: 100,
      },
    ])
  })

  it('drops future, withdrawn and expired announcements', () => {
    expect(toShellAnnouncements([row], 9)).toEqual([])
    expect(
      toShellAnnouncements(
        [row, { ...row, id: 'wsann_removed', withdrawnAt: 15 }],
        100
      )
    ).toEqual([])
  })
})
