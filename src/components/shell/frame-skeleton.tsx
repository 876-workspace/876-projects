import { EllipsisHorizontalIcon, SearchIcon } from '@/components/ui/icons'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  AppShell,
  AppShellBody,
  AppShellContent,
  AppShellMain,
  AppShellSidebarArea,
} from '@/design-system/layout/app-shell'
import { FrameTiming } from '@/lib/performance/frame-timing'
import { cn } from '@/lib/utils'

/** Keys only: how many neutral rows the sidebar and the dock hold. */
const SIDEBAR_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
/* Each of the dock's four destinations can be hidden by access, so none is
   drawn as itself. */
const DOCK_TABS = ['a', 'b', 'c', 'd']

/** The sidebar's boxes, sized as `Sidebar` sizes them. */
function SidebarSkeleton({ open }: { open: boolean }) {
  return (
    <aside
      data-slot="sidebar"
      data-state={open ? 'expanded' : 'collapsed'}
      data-console-ds=""
      className={cn(
        'bg-frame text-fg hidden h-svh shrink-0 flex-col overflow-hidden md:flex',
        open
          ? 'w-[var(--console-sidebar-width)]'
          : 'w-[var(--console-sidebar-collapsed)]'
      )}
    >
      <div
        data-slot="sidebar-header"
        className="flex flex-col gap-3 p-[var(--console-sidebar-pad)] pb-2"
      >
        <div
          className={cn(
            'flex items-center gap-2',
            open ? 'px-1' : 'flex-col px-0'
          )}
        >
          {/* The product's own mark, the same for everyone. */}
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="bg-action text-action-fg shadow-action text-small flex size-7 shrink-0 items-center justify-center rounded-(--console-radius-sm) font-semibold">
              P
            </span>
            {open ? (
              <span className="text-fg text-heading min-w-0 flex-1 truncate font-medium tracking-[-0.01em]">
                Projects
              </span>
            ) : null}
          </span>
          <Skeleton className="size-7 shrink-0 rounded-full" />
        </div>
        {open ? <Skeleton className="h-9 w-full" /> : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-[var(--console-sidebar-pad)] pb-3">
        <div
          className={cn(
            'flex flex-col gap-[var(--console-nav-gap)]',
            !open && 'items-center'
          )}
        >
          {SIDEBAR_ROWS.map((row) => (
            <div
              key={row}
              className={cn('ds-nav-item', !open && 'justify-center px-0')}
            >
              <Skeleton className="size-4 shrink-0" />
              {open ? <Skeleton className="h-3 w-24" /> : null}
            </div>
          ))}
        </div>
      </div>

      <div
        data-slot="sidebar-footer"
        className="flex flex-col gap-2 p-[var(--console-sidebar-pad)] pt-2"
      >
        <div className="border-divider border-t pt-2">
          <div
            className={cn(
              'flex w-full items-center gap-2.5',
              open ? 'px-1.5 py-1.5' : 'justify-center px-0 py-1'
            )}
          >
            <Skeleton className="size-9 shrink-0 rounded-full" />
            {open ? <Skeleton className="h-3 w-28" /> : null}
          </div>
        </div>
      </div>
    </aside>
  )
}

/**
 * What a signed-in page shows while access is being confirmed: the outer boxes
 * of the frame with neutral shapes. It knows nothing about the person, and one
 * piece of HTML fits every width. The page's own skeleton is the page's.
 */
export function FrameSkeleton({ sidebarOpen }: { sidebarOpen: boolean }) {
  return (
    <AppShell
      defaultOpen={sidebarOpen}
      role="status"
      aria-label="Loading 876 Projects"
    >
      <FrameTiming />
      <AppShellSidebarArea aria-hidden="true">
        <SidebarSkeleton open={sidebarOpen} />
      </AppShellSidebarArea>

      <AppShellContent aria-hidden="true">
        <AppShellBody>
          <AppShellMain>
            <div
              data-slot="topbar-space"
              data-console-ds=""
              data-reserve="float"
              className="ds-topbar-space"
            />
            <div data-slot="topbar" data-console-ds="" className="ds-topbar">
              <div className="ds-topbar-capsule ds-topbar-actions">
                <span className="ds-topbar-button">
                  <Skeleton className="size-5 rounded-full" />
                </span>
              </div>
            </div>

            <div
              data-slot="mobile-dock"
              data-console-ds=""
              className="ds-dock-bar"
            >
              <div className="ds-dock">
                {DOCK_TABS.map((tab) => (
                  <span key={tab} className="ds-dock-tab">
                    <Skeleton className="size-6 shrink-0" />
                    <Skeleton className="h-2 w-8" />
                  </span>
                ))}
                <span className="ds-dock-tab">
                  <EllipsisHorizontalIcon className="size-6 shrink-0" />
                  <span>More</span>
                </span>
              </div>
              <span className="ds-dock-search">
                <SearchIcon className="size-6" />
              </span>
            </div>
          </AppShellMain>
        </AppShellBody>
      </AppShellContent>
    </AppShell>
  )
}
