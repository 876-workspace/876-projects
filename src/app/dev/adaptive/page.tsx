import Link from 'next/link'
import { notFound } from 'next/navigation'

import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'
import { resolveInitialEnvironment } from '@/design-system/adaptive/environment/resolve-initial-environment'
import { cn } from '@/lib/utils'

import { ActionsSection } from './_sections/actions-section'
import { EnvironmentSection } from './_sections/environment-section'
import { ListsSection } from './_sections/lists-section'
import { OverlaysSection } from './_sections/overlays-section'
import { PwaSection } from './_sections/pwa-section'
import { RecordFixturePage, RecordsSection } from './_sections/records-section'
import { ShellFixturePage, ShellSection } from './_sections/shell-section'
import { StatesSection } from './_sections/states-section'
import { ViewsSection } from './_sections/views-section'
import {
  GALLERY_SECTIONS,
  resolveGallerySection,
  resolveRecordFixture,
  resolveShellFixture,
} from './sections'

export const metadata = { title: 'Adaptive gallery' }

/**
 * Development-only gallery of the adaptive layer. It sits outside the
 * authenticated (app) group, needs no session, calls no service and uses
 * fixture data only. Playwright's phone and desktop projects test the layer
 * here, because the cloud sessions cannot sign in (Console D14).
 */
export default async function AdaptiveGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const [environment, params] = await Promise.all([
    resolveInitialEnvironment(),
    searchParams,
  ])
  const section = resolveGallerySection(params.section)
  const fixture =
    section === 'shell' ? resolveShellFixture(params.fixture) : null

  const record =
    section === 'records' ? resolveRecordFixture(first(params.record)) : null

  // A record fixture is a whole page too: phone shell, record and dock.
  if (record)
    return (
      <EnvironmentProvider initial={environment}>
        <RecordFixturePage
          fixture={record}
          menu={pick(params.menu, ['open'])}
        />
      </EnvironmentProvider>
    )

  // A shell fixture is a whole phone page, without the gallery's chrome.
  if (fixture)
    return (
      <EnvironmentProvider initial={environment}>
        <ShellFixturePage
          fixture={fixture}
          more={pick(params.more, ['sheet', 'drawer'])}
          theme={pick(params.theme, ['light', 'dark'])}
          perf={pick(params.perf, ['full', 'lite'])}
        />
      </EnvironmentProvider>
    )

  return (
    <EnvironmentProvider initial={environment}>
      <div
        data-console-ds=""
        data-slot="adaptive-gallery"
        data-env-size={environment.size}
        data-env-input={environment.input}
        className="bg-frame text-fg min-h-svh"
      >
        <main className="mx-auto flex max-w-(--console-page-max) flex-col gap-(--console-page-gap) px-(--console-page-pad-left) pt-(--console-page-pad-top) pb-(--console-page-pad-bottom)">
          <h1 className="text-title text-fg">Adaptive gallery</h1>
          <nav aria-label="Gallery sections" className="ds-chip-row">
            {GALLERY_SECTIONS.map((item) => (
              <Link
                key={item.id}
                href={`/dev/adaptive?section=${item.id}`}
                aria-current={item.id === section ? 'page' : undefined}
                className={cn(
                  'ds-chip',
                  item.id === section && 'bg-raised text-fg'
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {section === 'environment' ? (
            <EnvironmentSection />
          ) : section === 'overlays' ? (
            <OverlaysSection />
          ) : section === 'actions' ? (
            <ActionsSection />
          ) : section === 'shell' ? (
            <ShellSection />
          ) : section === 'lists' ? (
            <ListsSection resource={first(params.resource)} />
          ) : section === 'views' ? (
            <ViewsSection />
          ) : section === 'records' ? (
            <RecordsSection />
          ) : section === 'pwa' ? (
            <PwaSection />
          ) : section === 'states' ? (
            <StatesSection />
          ) : (
            <p className="text-fg-muted">
              This section arrives in a later phase of the adaptive plan.
            </p>
          )}
        </main>
      </div>
    </EnvironmentProvider>
  )
}

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[]
): T | null {
  return allowed.find((item) => item === value) ?? null
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}
