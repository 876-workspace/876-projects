'use client'

import { useEffect } from 'react'

/** Clear other accounts/organizations before a draft can be restored. */
export function PostDraftScope({
  orgId,
  userId,
}: {
  orgId: string
  userId: string
}) {
  useEffect(() => {
    const prefix = '876-projects:posts:'
    const active = `${prefix}${encodeURIComponent(orgId)}:${encodeURIComponent(userId)}:`
    try {
      for (const key of Object.keys(localStorage))
        if (key.startsWith(prefix)) {
          try {
            const draft = JSON.parse(localStorage.getItem(key) ?? 'null')
            if (!key.startsWith(active) || !draft || draft.expires < Date.now())
              localStorage.removeItem(key)
          } catch {
            localStorage.removeItem(key)
          }
        }
    } catch {
      /* Storage may be unavailable. */
    }
  }, [orgId, userId])
  return null
}
