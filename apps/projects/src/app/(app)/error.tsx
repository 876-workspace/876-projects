'use client'

import { ProjectsButton } from '@/design-system/primitives/projects-button'

// Keeps the app shell mounted when a page below this layout throws while
// rendering, instead of escalating to global-error. It does not catch a throw
// from the layout beside it.
export default function ErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <div className="projects-page">
      <div className="flex max-w-xl flex-col gap-3 py-12">
        <h1 className="projects-page-title">Something went wrong</h1>
        <p className="text-fg-muted text-[12.5px]">
          {error.message || 'This section could not be rendered.'}
        </p>
        {error.digest ? (
          <p className="text-fg-subtle font-mono text-[11px]">{error.digest}</p>
        ) : null}
        <div>
          <ProjectsButton type="button" onClick={retry}>
            Try again
          </ProjectsButton>
        </div>
      </div>
    </div>
  )
}
