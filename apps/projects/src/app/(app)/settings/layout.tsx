import type { ReactNode } from 'react'

import { SettingsNav } from './_components/settings-nav'

/**
 * Projects settings shell: persistent local navigation beside the settings
 * content. Pages own their own headers; this owns the workspace split.
 */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="projects-page">
      <div className="flex min-w-0 flex-col gap-5 md:flex-row md:gap-5">
        <div className="min-w-0 md:w-52 md:shrink-0">
          <SettingsNav />
        </div>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  )
}
