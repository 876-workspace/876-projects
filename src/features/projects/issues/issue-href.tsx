'use client'

import { createContext, use } from 'react'

import { issueHref } from './issue-collection'

const IssueHrefContext =
  createContext<(identifier: string) => string>(issueHref)

export const IssueHrefProvider = IssueHrefContext.Provider

/**
 * Links to an Issue. Inside a list they keep the list's view, so the Issue's
 * page can step to the next one and go back.
 */
export function useIssueHref() {
  return use(IssueHrefContext)
}
