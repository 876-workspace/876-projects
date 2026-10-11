import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { mapMentionMembers, mapWikiPage, mapWikiRevision } from '../mappers'

import { WikiPageForm } from './wiki-forms'
import { WikiPageView } from './wiki-page-view'
import { WikiRevisionList } from './wiki-revision-list'
import { WikiTree } from './wiki-tree'
import type { MentionMember } from '@/types/collaboration'

async function loadMembers(orgId: string): Promise<readonly MentionMember[]> {
  const members = await loadMemberLabels(orgId)
  return mapMentionMembers(members.labels)
}

export async function ProjectWikiData({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const pagesResult = await projects.wiki.list(orgId, projectId, { limit: 100 })
  if (pagesResult.error || !pagesResult.data)
    return (
      <ProjectsNotice
        title="Wiki pages could not be loaded"
        description={
          pagesResult.error?.message ?? 'Wiki pages could not be loaded.'
        }
      />
    )

  return (
    <div className="flex flex-col gap-6">
      {canEdit ? (
        <div>
          <ProjectsButton
            href={`/projects/${encodeURIComponent(projectId)}/wiki/new`}
          >
            New page
          </ProjectsButton>
        </div>
      ) : null}
      <WikiTree
        pages={pagesResult.data.data.map(mapWikiPage)}
        hrefBase={`/projects/${encodeURIComponent(projectId)}/wiki`}
        currentPageId={null}
      />
    </div>
  )
}

export async function WikiPageData({
  orgId,
  projectId,
  pageRef,
  canEdit,
}: {
  orgId: string
  projectId: string
  pageRef: string
  canEdit: boolean
}) {
  const decoded = decodeURIComponent(pageRef)
  const [pageResult, pagesResult, membersResult] = await Promise.all([
    projects.wiki.retrieve(orgId, projectId, decoded),
    projects.wiki.list(orgId, projectId, { limit: 100 }),
    loadMemberLabels(orgId),
  ])
  if (pageResult.error?.code === 'projects/wiki-page-not-found') notFound()
  if (pageResult.error || !pageResult.data)
    return (
      <ProjectsNotice
        title="The wiki page could not be loaded"
        description={
          pageResult.error?.message ?? 'The wiki page could not be loaded.'
        }
      />
    )

  const page = mapWikiPage(pageResult.data)
  const revisionsResult = await projects.wiki.listRevisions(
    orgId,
    projectId,
    pageResult.data.id,
    { limit: 50 }
  )
  const revisions = (revisionsResult.data?.data ?? []).map((revision, index) =>
    mapWikiRevision(
      revision,
      { index, total: pageResult.data.revisionCount },
      membersResult.labels
    )
  )

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside aria-label="Wiki pages">
        <WikiTree
          pages={(pagesResult.data?.data ?? []).map(mapWikiPage)}
          hrefBase={`/projects/${encodeURIComponent(projectId)}/wiki`}
          currentPageId={page.id}
        />
      </aside>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <ProjectsButton
              variant="secondary"
              href={`/projects/${encodeURIComponent(projectId)}/wiki/${encodeURIComponent(page.slug)}/edit`}
            >
              Edit
            </ProjectsButton>
          ) : null}
        </div>
        <WikiPageView page={page} bodyMarkdown={pageResult.data.body} />
        {canEdit ? (
          <WikiRevisionList
            projectId={projectId}
            pageRef={pageResult.data.id}
            pageTitle={page.title}
            revisions={revisions}
            currentRevisionId={pageResult.data.currentRevisionId ?? null}
          />
        ) : null}
      </div>
    </div>
  )
}

export async function WikiNewPageData({
  orgId,
  userId,
  projectId,
}: {
  orgId: string
  userId: string
  projectId: string
}) {
  const [pagesResult, members] = await Promise.all([
    projects.wiki.list(orgId, projectId, { limit: 100 }),
    loadMembers(orgId),
  ])
  return (
    <WikiPageForm
      projectId={projectId}
      initialBody=""
      pages={(pagesResult.data?.data ?? []).map((page) => ({
        id: page.id,
        title: page.title,
      }))}
      members={members}
      draftScope={{
        tenantId: orgId,
        userId,
        projectId,
        pageId: null,
        kind: 'wiki',
      }}
    />
  )
}

export async function WikiEditPageData({
  orgId,
  userId,
  projectId,
  pageRef,
}: {
  orgId: string
  userId: string
  projectId: string
  pageRef: string
}) {
  const decoded = decodeURIComponent(pageRef)
  const [pageResult, pagesResult, members] = await Promise.all([
    projects.wiki.retrieve(orgId, projectId, decoded),
    projects.wiki.list(orgId, projectId, { limit: 100 }),
    loadMembers(orgId),
  ])
  if (pageResult.error?.code === 'projects/wiki-page-not-found') notFound()
  if (pageResult.error || !pageResult.data)
    return (
      <ProjectsNotice
        title="The wiki page could not be loaded"
        description={
          pageResult.error?.message ?? 'The wiki page could not be loaded.'
        }
      />
    )
  return (
    <WikiPageForm
      projectId={projectId}
      page={mapWikiPage(pageResult.data)}
      initialBody={pageResult.data.body}
      pages={(pagesResult.data?.data ?? []).map((page) => ({
        id: page.id,
        title: page.title,
      }))}
      members={members}
      draftScope={{
        tenantId: orgId,
        userId,
        projectId,
        pageId: pageResult.data.id,
        kind: 'wiki',
      }}
    />
  )
}
