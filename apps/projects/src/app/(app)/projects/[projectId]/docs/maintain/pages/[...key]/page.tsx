import { notFound } from 'next/navigation'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export default async function DocsProvenancePage({
  params,
}: {
  params: Promise<{ projectId: string; key: string[] }>
}) {
  await requireAppAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, key } = await params
  const result = await projects.docs.pageByKey(orgId, projectId, key.join('/'))
  if (result.error?.code === 'projects/docs-page-not-found') notFound()
  if (result.error)
    return (
      <ProjectsNotice
        title="Source details unavailable"
        description={result.error.message}
      />
    )
  const detail = result.data
  return (
    <article className="projects-page max-w-4xl">
      <h1 className="876-page-title">{detail.page.title} — Source details</h1>
      <p className="text-fg-muted">
        Publication: {detail.publication?.boundary ?? 'Historical publication'}{' '}
        {detail.publication?.revision ?? ''}
      </p>
      {detail.sections.map((section) => (
        <section key={section.id} className="border-line mt-6 border-t pt-4">
          <h2 className="font-medium">{section.title}</h2>
          <p>
            Version {section.version} · {section.owner}
          </p>
          <pre className="mt-3 overflow-auto text-[12px] whitespace-pre-wrap">
            {JSON.stringify(
              {
                provenance: section.provenance ?? null,
                verifiedRevision: section.verifiedRevision,
                verifiedAt: section.verifiedAt,
                sourceFingerprint: section.sourceFingerprint,
                generator: section.generated,
              },
              null,
              2
            )}
          </pre>
        </section>
      ))}
    </article>
  )
}
