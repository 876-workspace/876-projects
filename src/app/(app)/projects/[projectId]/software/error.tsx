'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'

export default function SoftwareError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <div className="projects-page">
      <div className="flex max-w-xl flex-col gap-3 py-12">
        <h1 className="projects-page-title">Software could not be shown</h1>
        <p className="text-fg-muted text-small">
          {error.message || 'This page could not be rendered.'}
        </p>
        <div>
          <ProjectsButton type="button" onClick={retry}>
            Try again
          </ProjectsButton>
        </div>
      </div>
    </div>
  )
}
