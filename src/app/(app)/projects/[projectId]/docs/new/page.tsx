import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { docsApplyPatchInputSchema } from '@876/projects/contracts'
import { FormRow } from '@/design-system/forms/form-row'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { docsPageHref } from '@/features/docs/docs-tree'
import { Callout } from '@/design-system/data/callout'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { Input } from '@/design-system/forms/input'
import { ActionSubmitButton } from '@/design-system/primitives/action-submit-button'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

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
    <Page>
      <PageBack href={base} label="Docs" />
      <PageTitle>Create documentation</PageTitle>
      {error ? (
        <Callout tone="negative" role="alert" label="Page could not be created">
          {error}
        </Callout>
      ) : null}
      <GuardedForm action={create} className="grid max-w-3xl gap-4">
        <FormRow label="Title" htmlFor="docs-title" required>
          <Input id="docs-title" name="title" required maxLength={300} />
        </FormRow>
        <FormRow label="Page key" htmlFor="docs-key" required>
          <Input
            id="docs-key"
            name="key"
            required
            maxLength={320}
            placeholder="guides/getting-started"
          />
        </FormRow>
        <FormRow label="Summary" htmlFor="docs-summary" required>
          <Input id="docs-summary" name="summary" required maxLength={160} />
        </FormRow>
        <FormRow label="Content" htmlFor="docs-body" required>
          <textarea
            id="docs-body"
            name="body"
            required
            minLength={40}
            maxLength={12000}
            rows={16}
            className="border-line bg-raised text-fg block w-full rounded-md border p-3"
          />
        </FormRow>
        <div>
          <ActionSubmitButton>Publish</ActionSubmitButton>
        </div>
      </GuardedForm>
    </Page>
  )
}
