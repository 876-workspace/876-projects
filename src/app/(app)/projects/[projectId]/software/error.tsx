'use client'
import { Button } from '@/design-system/primitives/button'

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
          <Button type="button" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    </div>
  )
}
