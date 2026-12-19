import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Markdown } from '@/components/ui/components/markdown'
import { Callout } from '@/design-system/data/callout'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Page, PageBack } from '@/design-system/layout/page'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Published project update' }

export default async function ProjectUpdateArticlePage({
  params,
}: {
  params: Promise<{ updateId: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { updateId } = await params
  const result = await projects.statusUpdates.feedArticle(orgId, updateId)
  if (result.error?.code === 'projects/status-update-not-found') notFound()
  const update = result.data
  if (!update)
    return (
      <Page>
        <PageBack href="/project-updates" label="Project updates" />
        <Callout tone="negative" role="alert" label="Update unavailable">
          {result.error?.message ?? 'This update could not be loaded.'}
        </Callout>
      </Page>
    )
  const subject =
    update.subjectType === 'project' ? '/projects' : '/initiatives'
  return (
    <Page>
      <PageBack href="/project-updates" label="Project updates" />
      <RecordDetail.Header
        title={update.subjectName}
        back={{ href: '/project-updates', label: 'Project updates' }}
        meta={[
          `Published ${new Date(update.publishedAt * 1000).toLocaleDateString(
            'en',
            { timeZone: 'UTC' }
          )}`,
          update.health.replaceAll('-', ' '),
        ]}
      />
      <article className="max-w-3xl space-y-4">
        <Link
          href={`${subject}/${encodeURIComponent(update.subjectId)}`}
          className="underline"
        >
          Open {update.subjectType}
        </Link>
        <Markdown content={update.body} />
      </article>
    </Page>
  )
}
