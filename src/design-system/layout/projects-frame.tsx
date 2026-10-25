import type { ReactNode } from 'react'

/** Projects-owned full-viewport workspace: sidebar and content share one shell. */
export function ProjectsFrame({
  sidebar,
  mobileBar,
  children,
}: {
  sidebar: ReactNode
  mobileBar: ReactNode
  children: ReactNode
}) {
  return (
    <div className="projects-root">
      {sidebar}
      <div className="projects-main">{children}</div>
      {mobileBar}
    </div>
  )
}
