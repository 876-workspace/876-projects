import Link from 'next/link'
import { z } from 'zod'
import { Callout } from '@/design-system/data/callout'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { buttonVariants } from '@/design-system/primitives/button'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { CompactOnly } from '@/design-system/adaptive/environment/size-class-gate'
import { PageHeaderActions } from '@/design-system/adaptive/page-header/page-header-actions'
import { cn } from '@/lib/utils'
import { DiscardIssueDraft } from '@/features/projects/components/discard-issue-draft'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Issue drafts' }

export default async function IssueDraftsPage({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const { orgId } = await requireProjectsContext()
  const cursor = z.uuid().safeParse((await searchParams).after)
  const { data, error } = await projects.issues.listDrafts(
    orgId,
    cursor.success ? cursor.data : undefined
  )
  return (
    <Page>
      <PageBack href="/issues" label="Issues" />
      <PageHeader>
        <PageTitle>Issue drafts</PageTitle>
        <PageDescription>
          Only you can see these drafts in this workspace.
        </PageDescription>
      </PageHeader>
      <div className="max-w-3xl space-y-4">
        <CompactOnly>
          <PageHeaderActions
            actions={[newAction('issues.drafts', '/issues/new', 'New issue')]}
          />
        </CompactOnly>
        <Link
          href="/issues/new"
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'compact:hidden'
          )}
        >
          New issue
        </Link>
        {error || !data ? (
          <Callout role="alert" tone="negative" label="Drafts unavailable">
            {error?.message ?? 'Drafts could not be loaded.'}{' '}
            <Link className="underline" href="/issues/drafts">
              Start at the first page
            </Link>
          </Callout>
        ) : data.items.length === 0 ? (
          <p>No saved drafts yet.</p>
        ) : (
          <ul className="divide-line divide-y">
            {data.items.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-3 py-3"
              >
                <div className="grid flex-1 gap-1">
                  <span>{row.title.trim() || 'Untitled draft'}</span>
                  <time
                    className="text-fg-muted text-caption"
                    dateTime={new Date(row.updatedAt * 1000).toISOString()}
                  >
                    {new Date(row.updatedAt * 1000).toLocaleString('en', {
                      timeZone: 'UTC',
                    })}{' '}
                    UTC
                  </time>
                </div>
                <Link
                  className="underline"
                  href={`/issues/new?draftId=${encodeURIComponent(row.id)}`}
                  aria-label={`Resume ${row.title.trim() || 'untitled draft'}`}
                >
                  Resume
                </Link>
                <DiscardIssueDraft id={row.id} revision={row.revision} />
              </li>
            ))}
          </ul>
        )}
        {data?.next ? (
          <Link
            className="underline"
            href={`/issues/drafts?after=${encodeURIComponent(data.next)}`}
          >
            Older drafts
          </Link>
        ) : null}
      </div>
    </Page>
  )
}
