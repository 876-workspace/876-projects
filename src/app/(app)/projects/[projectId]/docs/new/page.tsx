import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { docsApplyPatchInputSchema } from '@876/projects/contracts'
import { ProjectsFormRow as FormRow } from '@/design-system/forms/projects-form-row'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { docsPageHref } from '@/features/docs/docs-tree'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'New doc')
}

export default async function NewDocsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ error?: string }>
}) {
  await requireAppAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  const { projectId } = await params
  const { error } = await searchParams
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  async function create(formData: FormData) {
    'use server'
    await requireAppAccess({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    const { orgId, userId } = await requireProjectsContext()
    const input = docsApplyPatchInputSchema.safeParse({
      operation: 'patch',
      runId: null,
      draftedBy: { kind: 'user', id: userId },
      createPage: {
        key: formData.get('key'),
        title: formData.get('title'),
        summary: formData.get('summary'),
        mode: 'explanation',
        audience: 'user',
        visibility: 'internal',
      },
      sections: [
        {
          key: 'overview',
          title: 'Overview',
          order: 0,
          owner: 'authored',
          bodyMarkdown: formData.get('body'),
          contentFormat: 'markdown',
          provenance: {
            origin: 'user-stated',
            trust: 'agent-attested',
            sources: [],
            verifiedAt: Math.floor(Date.now() / 1000),
          },
        },
      ],
    })
    if (!input.success)
      redirect(
        `${base}/new?error=${encodeURIComponent('Provide a title, page key, summary and content.')}`
      )
    const result = await projects.docs.patch(orgId, projectId, input.data)
    if (result.error)
      redirect(`${base}/new?error=${encodeURIComponent(result.error.message)}`)
    if (result.data.operation !== 'patch')
      throw new Error('Unexpected documentation operation.')
    const published = await projects.docs.publish(
      orgId,
      projectId,
      result.data.revisionId,
      { boundary: 'workspace-observation', revision: null }
    )
    if (published.error)
      redirect(
        `${base}/new?error=${encodeURIComponent(published.error.message)}`
      )
    revalidatePath(base)
    redirect(docsPageHref(base, result.data.pageKey))
  }
  return (
    <div className="projects-page">
      <h1 className="projects-page-title">Create documentation</h1>
      {error ? (
        <ProjectsNotice title="Page could not be created" description={error} />
      ) : null}
      <form action={create} className="grid max-w-3xl gap-4">
        <FormRow label="Title" htmlFor="docs-title" required>
          <ProjectsInput
            id="docs-title"
            name="title"
            required
            maxLength={300}
          />
        </FormRow>
        <FormRow label="Page key" htmlFor="docs-key" required>
          <ProjectsInput
            id="docs-key"
            name="key"
            required
            maxLength={320}
            placeholder="guides/getting-started"
          />
        </FormRow>
        <FormRow label="Summary" htmlFor="docs-summary" required>
          <ProjectsInput
            id="docs-summary"
            name="summary"
            required
            maxLength={160}
          />
        </FormRow>
        <FormRow label="Content" htmlFor="docs-body" required>
          <textarea
            id="docs-body"
            name="body"
            required
            minLength={40}
            maxLength={12000}
            rows={16}
            className="border-line bg-surface text-fg block w-full rounded-md border p-3"
          />
        </FormRow>
        <div>
          <ProjectsButton type="submit">Publish</ProjectsButton>
        </div>
      </form>
    </div>
  )
}
