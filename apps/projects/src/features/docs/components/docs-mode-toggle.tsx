'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'

export function DocsModeToggle({
  base,
  userId,
  canMaintain,
  mode = 'reader',
}: {
  base: string
  userId: string
  canMaintain: boolean
  mode?: 'reader' | 'maintain'
}) {
  const router = useRouter()
  const pathname = usePathname()
  const key = `projects:docs-mode:${userId}:${base}`
  useEffect(() => {
    if (!canMaintain || pathname !== base) return
    try {
      if (localStorage.getItem(key) === 'maintain')
        router.replace(`${base}/maintain`)
    } catch {
      // Browser storage may be disabled; the two links still work.
    }
  }, [base, canMaintain, key, pathname, router])
  if (!canMaintain) return null
  function remember(value: 'reader' | 'maintain') {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Preference persistence is optional when browser storage is disabled.
    }
  }
  return (
    <nav
      aria-label="Docs view"
      className="text-fg-muted flex gap-3 text-[13px]"
    >
      <Link
        href={base}
        onClick={() => remember('reader')}
        aria-current={mode === 'reader' ? 'page' : undefined}
        className="hover:text-fg aria-[current=page]:text-fg"
      >
        Read
      </Link>
      <Link
        href={`${base}/maintain`}
        onClick={() => remember('maintain')}
        aria-current={mode === 'maintain' ? 'page' : undefined}
        className="hover:text-fg aria-[current=page]:text-fg"
      >
        Maintain
      </Link>
    </nav>
  )
}
