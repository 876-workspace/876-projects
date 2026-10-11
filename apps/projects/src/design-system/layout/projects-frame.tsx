import type { ReactNode } from 'react'

/**
 * Projects-owned application frame. Desktop renders the gray outer canvas
 * with the rounded workspace (sidebar + scrolling main panel); phones render
 * edge-to-edge content with the mobile tab bar. One DOM tree — CSS switches
 * the presentation at the sm breakpoint.
 */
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
