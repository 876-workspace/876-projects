import type { ReactNode } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsSheetClose,
  ProjectsSheetContent,
  ProjectsSheetTitle,
} from '@/design-system/overlays/projects-sheet'

export function IssueDetailsRail({
  details,
  children,
  showDesktop = true,
}: {
  details: ReactNode
  children: ReactNode
  showDesktop?: boolean
}) {
  return (
    <>
      <aside
        className={`${showDesktop ? 'min-[901px]:block' : 'min-[901px]:hidden'} hidden min-w-0 min-[901px]:sticky min-[901px]:top-0 min-[901px]:max-h-[calc(100svh-2rem)] min-[901px]:overflow-y-auto`}
      >
        <div className="flex flex-col gap-4">
          {details}
          <div className="border-line bg-surface rounded-card overflow-hidden border">
            {children}
          </div>
        </div>
      </aside>
      <ProjectsSheetContent
        side="bottom"
        showCloseButton={false}
        overlayClassName="bg-black/40 supports-backdrop-filter:backdrop-blur-none"
        className="h-[78svh] max-h-[78svh] gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)] motion-reduce:transition-none min-[901px]:hidden"
      >
        <div className="bg-surface/95 border-line sticky top-0 z-10 flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="bg-line-strong h-1.5 w-8 rounded-full"
            />
            <ProjectsSheetTitle>Details</ProjectsSheetTitle>
          </div>
          <ProjectsSheetClose
            render={
              <ProjectsButton type="button" variant="ghost" size="sm">
                Close
              </ProjectsButton>
            }
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex flex-col gap-4 [&_[data-issue-details-card]_aside>div]:border-0 [&_[data-issue-details-card]_aside>div]:bg-transparent">
            {details}
            <div className="overflow-hidden">{children}</div>
          </div>
        </div>
      </ProjectsSheetContent>
    </>
  )
}
