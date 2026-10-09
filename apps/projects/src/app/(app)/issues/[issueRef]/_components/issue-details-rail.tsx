import { Button } from '@876/ui/button'
import { SheetClose, SheetContent, SheetTitle } from '@876/ui/sheet'
import type { ReactNode } from 'react'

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
        className={`${showDesktop ? 'min-[901px]:block' : 'min-[901px]:hidden'} 876-scroll hidden min-w-0 min-[901px]:sticky min-[901px]:top-[3.5rem] min-[901px]:max-h-[calc(100svh-var(--topbar-h,4rem)-4.5rem)] min-[901px]:overflow-y-auto`}
      >
        <div className="space-y-3">
          {details}
          <div className="876-card overflow-hidden p-0">{children}</div>
        </div>
      </aside>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        overlayClassName="bg-black/40 supports-backdrop-filter:backdrop-blur-none"
        className="h-[78svh] max-h-[78svh] gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)] motion-reduce:transition-none min-[901px]:hidden"
      >
        <div className="bg-background/95 sticky top-0 z-10 flex items-center justify-between border-b px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="bg-muted h-1.5 w-8 rounded-full"
            />
            <SheetTitle className="876-section-title">Details</SheetTitle>
          </div>
          <SheetClose
            render={
              <Button type="button" variant="ghost" size="sm">
                Close
              </Button>
            }
          />
        </div>
        <div className="876-scroll min-h-0 flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="space-y-3 [&_[data-issue-details-card]]:border-0 [&_[data-issue-details-card]]:bg-transparent [&_[data-issue-details-card]]:p-0 [&_[data-issue-details-card]]:shadow-none">
            {details}
            <div className="overflow-hidden">{children}</div>
          </div>
        </div>
      </SheetContent>
    </>
  )
}
