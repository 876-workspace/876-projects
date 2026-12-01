'use client'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Button } from '@/design-system/primitives/button'

export default function SoftwareError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <Page>
      <div className="flex max-w-xl flex-col gap-3 py-12">
        <PageTitle>Software could not be shown</PageTitle>
        <p className="text-fg-muted text-small">
          {error.message || 'This page could not be rendered.'}
        </p>
        <div>
          <Button type="button" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    </Page>
  )
}
