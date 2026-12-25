import { Suspense, type ReactNode } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { FrameSkeleton } from '@/components/shell/frame-skeleton'
import { savedSidebarOpen } from '@/design-system/layout/sidebar-cookie'
import { hasSessionCookie } from '@/lib/auth/session-cookie-presence'
import { signInPath } from '@/lib/auth/reauth'

import { SignedInFrame } from './_components/signed-in-frame'

/**
 * Sends the frame's skeleton at once and confirms access behind it. Without a
 * session cookie nothing is streamed, so sign-in is still a plain redirect.
 *
 * Every page keeps its own access check: React renders a page beside its
 * layout, so this layout does not protect it.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await hasSessionCookie())) redirect(signInPath(false))

  return (
    <Suspense
      fallback={
        <FrameSkeleton sidebarOpen={savedSidebarOpen(await cookies())} />
      }
    >
      <SignedInFrame>{children}</SignedInFrame>
    </Suspense>
  )
}
