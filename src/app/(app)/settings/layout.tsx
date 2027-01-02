import type { ReactNode } from 'react'

import { resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'

import { Page } from '@/design-system/layout/page'
import { SettingsNav } from './_components/settings-nav.js'
import { resolveSettingsNav } from './_lib/resolve-settings-nav.js'

/**
 * Projects settings shell: persistent local navigation beside the settings
 * content. Pages own their own headers; this owns the workspace split. The
 * navigation is filtered server-side to the sections the viewer may open;
 * when access cannot be resolved the nav renders empty and each destination
 * page still enforces its own guard.
 */
export default async function SettingsLayout({
  children,
}: {
  children: ReactNode
}) {
  const { userId, orgId } = await requireProjectsContext()
  const result = await resolveAccessContext(userId, orgId)

  return (
    <Page>
      <div
        data-list-columns=""
        className="flex min-w-0 flex-col gap-5 md:flex-row md:gap-5"
      >
        <div className="min-w-0 md:w-52 md:shrink-0">
          <SettingsNav
            groups={
              result.status === 'ok' ? resolveSettingsNav(result.context) : []
            }
          />
        </div>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </Page>
  )
}
