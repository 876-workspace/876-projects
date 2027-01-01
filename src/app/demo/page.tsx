import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'
import { resolveInitialEnvironment } from '@/design-system/adaptive/environment/resolve-initial-environment'

import { LiveData } from './live-data'
import { PartFinder } from './part-finder'
import { LiveViewTemplate } from './live-view-template'

export const metadata: Metadata = { title: 'Live view demo' }

function serverTime() {
  return Math.floor(Date.now() / 1000)
}

/**
 * Development-only page for redesigning the live view, without the shell. The
 * template is made up and needs no session; live data checks access itself.
 */
export default async function LiveViewDemoPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>
}) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const view = (await searchParams).view === 'live' ? 'live' : 'template'
  const environment = await resolveInitialEnvironment()
  const now = serverTime()

  return (
    <EnvironmentProvider initial={environment}>
      <div data-console-ds="" className="bg-frame text-fg min-h-svh">
        <main className="mx-auto max-w-(--console-page-max) px-(--console-page-pad-left) pt-(--console-page-pad-top) pb-20">
          <h1 className="sr-only">Live view</h1>
          <PartFinder key={view} view={view}>
            {view === 'live' ? (
              <LiveData now={now} />
            ) : (
              <LiveViewTemplate now={now} />
            )}
          </PartFinder>
        </main>
      </div>
    </EnvironmentProvider>
  )
}
