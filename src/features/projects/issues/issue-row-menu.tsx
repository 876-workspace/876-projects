'use client'

import { createContext, use, useState, type ReactNode } from 'react'
import type { Issue } from '@876/projects/contracts'

import { IssueActionsMenu } from '@/features/projects/components/issue-actions-menu'

import { useIssuesContext } from './issues-context'

type OpenMenu = {
  openId: string | null
  setOpenId: (id: string | null) => void
}

const OpenMenuContext = createContext<OpenMenu>({
  openId: null,
  setOpenId: () => {},
})

/** Lets a row's right click open the same menu as its button. */
export function IssueRowMenus({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <OpenMenuContext value={{ openId, setOpenId }}>{children}</OpenMenuContext>
  )
}

export const useIssueRowMenus = () => use(OpenMenuContext)

/** What can be done with one Issue of a list. */
export function IssueRowMenu({ issue }: { issue: Issue }) {
  const { reference, rowActions } = useIssuesContext()
  const { openId, setOpenId } = useIssueRowMenus()
  return (
    <IssueActionsMenu
      issue={issue}
      statuses={reference.statuses}
      projects={reference.projects}
      currentUserId={reference.currentUserId}
      actions={rowActions?.(issue)}
      open={openId === issue.id}
      onOpenChange={(open) => setOpenId(open ? issue.id : null)}
    />
  )
}
