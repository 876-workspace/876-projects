import { notFound } from 'next/navigation'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import {
  errorCatalogSnapshotSchema,
  errorAnnotationEvidenceSchema,
} from '@876/projects/contracts'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { canAccess } from '@/lib/auth/access-context'
import { DocsApproval } from '@/features/projects/docs/docs-approval'
import { readMaintainPageDetail } from '@/features/projects/docs/maintain-page-detail'
import { Callout } from '@/design-system/data/callout'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { ActionSubmitButton } from '@/design-system/primitives/action-submit-button'

export default async function DocsProvenancePage({
  params,
}: {
  params: Promise<{ projectId: string; key: string[] }>
}) {
  const access = await requireAppAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, key } = await params
  const canMaintain = canAccess(access, 'docs.maintain')
  const result = await readMaintainPageDetail({
    orgId,
    projectId,
    pageKey: key.join('/'),
    canMaintain,
  })
  if (result.error?.code === 'projects/docs-page-not-found') notFound()
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Source details unavailable">
        {result.error.message}
      </Callout>
    )
  const detail = result.data
  const pageKey = key.join('/')
  async function markReviewed(form: FormData) {
    'use server'
    await requireAppAccess({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    const { orgId: organizationId } = await requireProjectsContext()
    const latest = await readMaintainPageDetail({
      orgId: organizationId,
      projectId,
      pageKey,
      canMaintain,
    })
    if (latest.error) throw new Error(latest.error.message)
    const code = String(form.get('code'))
    const errors = latest.data.sections.flatMap((section) => {
      const parsed = errorCatalogSnapshotSchema.safeParse(
        section.generated?.snapshot
      )
      return parsed.success ? parsed.data.errors : []
    })
    const entry = errors.find((error) => error.code === code)
    if (!entry?.annotation || !entry.annotationProvenance)
      throw new Error('Read the current error explanation before reviewing it.')
    const evidence = errorAnnotationEvidenceSchema.parse({
      origin: entry.annotationProvenance.origin,
      sources: entry.annotationProvenance.sources,
      decision: entry.annotationProvenance.decision,
      reviewState: 'reviewed',
    })
    const updated = await projects.docs.annotateError(
      organizationId,
      projectId,
      code,
      {
        annotation: {
          meaning: entry.annotation.meaning,
          expectedVersion: Number(form.get('version')),
        },
        evidence,
      }
    )
    if (updated.error) throw new Error(updated.error.message)
    revalidatePath(`/projects/${encodeURIComponent(projectId)}/docs`)
    redirect(
      `/projects/${encodeURIComponent(projectId)}/docs/maintain/pages/${pageKey}`
    )
  }
  return (
    <Page>
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/docs/maintain`}
        label="Maintain docs"
      />
      <article className="flex max-w-4xl flex-col gap-[var(--console-page-gap)]">
        <PageTitle>{detail.page.title} — Source details</PageTitle>
        <DocsApproval
          projectId={projectId}
          pageRef={detail.page.id}
          approval={detail.approval}
          canApprove={canMaintain}
        />
        <p className="text-fg-muted">
          Publication:{' '}
          {detail.publication?.boundary ?? 'Historical publication'}{' '}
          {detail.publication?.revision ?? ''}
        </p>
        <pre className="text-caption whitespace-pre-wrap">
          {JSON.stringify(detail.publication?.evidence ?? null, null, 2)}
        </pre>
        {detail.sections
          .flatMap((section) => {
            const parsed = errorCatalogSnapshotSchema.safeParse(
              section.generated?.snapshot
            )
            return parsed.success ? parsed.data.errors : []
          })
          .filter(
            (entry) =>
              entry.annotation &&
              entry.annotationProvenance?.reviewState !== 'reviewed'
          )
          .map((entry) => (
            <form
              key={entry.code}
              action={markReviewed}
              className="mt-3 flex items-center gap-3"
            >
              <code>{entry.code}</code>
              <input type="hidden" name="code" value={entry.code} />
              <input
                type="hidden"
                name="version"
                value={entry.annotationVersion ?? 0}
              />
              <ActionSubmitButton variant="secondary">
                Mark reviewed
              </ActionSubmitButton>
            </form>
          ))}
        {detail.sections.map((section) => (
          <section key={section.id} className="border-line mt-6 border-t pt-4">
            <h2 className="font-medium">{section.title}</h2>
            <p>
              Version {section.version} · {section.owner}
            </p>
            <pre className="text-caption mt-3 overflow-auto whitespace-pre-wrap">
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
    </Page>
  )
}
