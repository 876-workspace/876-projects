export const QUICK_CREATE_EVENT = '876:quick-create-issue'

export type QuickCreateContext = {
  projectId?: string
  status?: string
  assigneeUserId?: string
  parentIssueId?: string
}

/** Opens the single global quick-create dialog, mounted by the app shell. */
export function openQuickCreateIssue(context: QuickCreateContext = {}) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<QuickCreateContext>(QUICK_CREATE_EVENT, {
      detail: context,
    })
  )
}
