'use client'

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { Button } from '@876/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@876/ui/sheet'
import { cn } from '@876/ui/lib/utils'

const WorkspaceContext = createContext<{
  open: boolean
  setOpen: (open: boolean) => void
} | null>(null)
const desktopQuery = '(min-width: 1100px)'
function subscribe(listener: () => void) {
  const query = window.matchMedia(desktopQuery)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
function desktopSnapshot() {
  return window.matchMedia(desktopQuery).matches
}
function serverSnapshot() {
  return true
}

export function IssueWorkspace({
  children,
  className,
  ...props
}: ComponentProps<'div'>) {
  const [open, setOpen] = useState(false)
  return (
    <WorkspaceContext.Provider value={{ open, setOpen }}>
      <div
        className={cn(
          'bg-background flex min-h-0 w-full min-w-0 flex-col min-[1100px]:h-full min-[1100px]:overflow-hidden',
          className
        )}
        {...props}
      >
        {children}
      </div>
    </WorkspaceContext.Provider>
  )
}
export function IssueWorkspaceMasthead({ children }: { children: ReactNode }) {
  return (
    <div className="bg-background shrink-0 border-b px-4 pt-5 min-[1100px]:px-8 sm:max-[1100px]:px-6">
      {children}
    </div>
  )
}
export function IssueWorkspaceBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 min-w-0 flex-1 min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1fr)_22rem] min-[1100px]:grid-rows-[minmax(0,1fr)] min-[1100px]:overflow-hidden">
      {children}
    </div>
  )
}
export function IssueWorkspaceMain({ children }: { children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label="Issue content"
      tabIndex={0}
      className="focus-visible:outline-primary min-h-0 min-w-0 focus-visible:outline focus-visible:outline-2 min-[1100px]:overflow-y-auto"
    >
      <div className="mx-auto w-full max-w-[1000px] min-w-0 px-4 py-7 [overflow-wrap:anywhere] min-[1100px]:px-8 sm:max-[1100px]:px-6">
        {children}
      </div>
    </div>
  )
}
export function IssueWorkspaceDetailsButton() {
  const workspace = useContext(WorkspaceContext)
  return (
    <Button
      variant="outline"
      size="sm"
      className="min-[1100px]:hidden"
      onClick={() => workspace?.setOpen(true)}
    >
      Details
    </Button>
  )
}
export function IssueWorkspaceInspector({ children }: { children: ReactNode }) {
  const workspace = useContext(WorkspaceContext)
  const desktop = useSyncExternalStore(
    subscribe,
    desktopSnapshot,
    serverSnapshot
  )
  if (!desktop)
    return (
      <Sheet
        open={workspace?.open ?? false}
        onOpenChange={(open) => workspace?.setOpen(open)}
      >
        <SheetContent>
          <SheetHeader className="shrink-0">
            <SheetTitle>Issue details</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 pb-6 [overflow-wrap:anywhere]">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    )
  return (
    <aside
      aria-label="Issue details"
      tabIndex={0}
      className="focus-visible:outline-primary hidden min-h-0 min-w-0 overflow-y-auto border-l px-5 py-7 [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 min-[1100px]:block"
    >
      {children}
    </aside>
  )
}
export function IssueWorkspaceSection({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="scroll-mt-6 border-b py-7 first:pt-0 last:border-b-0"
    >
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}
export function IssueSectionNav({ delivery = true }: { delivery?: boolean }) {
  return (
    <nav
      aria-label="Issue sections"
      className="-mb-px flex gap-6 overflow-x-auto text-sm"
    >
      {[
        'Overview',
        ...(delivery ? ['Delivery'] : []),
        'Activity',
        'Discussion',
        'Files',
      ].map((section) => (
        <a
          key={section}
          href={`#${section.toLowerCase()}`}
          className="text-muted-foreground hover:border-primary hover:text-foreground focus-visible:outline-primary shrink-0 border-b-2 border-transparent py-3 focus-visible:outline focus-visible:outline-2"
        >
          {section}
        </a>
      ))}
    </nav>
  )
}
