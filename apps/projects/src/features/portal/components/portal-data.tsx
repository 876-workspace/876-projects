import { Markdown } from '@876/ui/markdown'
import { stripMentionTokens } from '@/features/collaboration/mentions'
import { loadMemberLabels } from '@/features/projects/member-labels'
import Link from 'next/link'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { getPortalClient } from '@/lib/clients/portal'

import { PortalReplyForm } from './portal-reply-form'
import type { PortalAccess } from '@/types/access'

function portalBase(projectId: string): string {
  return `/portal/${encodeURIComponent(projectId)}`
}

function fail(title: string, message: string) {
  return <ProjectsNotice title={title} description={message} />
}

export async function PortalOverviewData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const [milestones, activity, issues, files] = await Promise.all([
    portal.listMilestones(access.orgId, projectId, { limit: 5 }),
    portal.listActivity(access.orgId, projectId, { limit: 10 }),
    portal.listIssues(access.orgId, projectId, { limit: 5 }),
    portal.listAttachments(access.orgId, projectId, { limit: 5 }),
  ])
  if (milestones.error || activity.error || issues.error || files.error)
    return fail(
      'Overview could not be loaded',
      'The portal data was unavailable.'
    )

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Latest work" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Latest work</h2>
        {(issues.data?.data ?? []).length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No shared work yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(issues.data?.data ?? []).map((issue) => (
              <li
                key={issue.id}
                className="border-line rounded-[14px] border px-4 py-3"
              >
                <Link
                  href={`${portalBase(projectId)}/work/${encodeURIComponent(issue.identifier)}`}
                  className="text-fg text-[12.5px] font-medium hover:underline"
                >
                  {issue.title}
                </Link>
                <p className="text-fg-muted text-[11.5px]">
                  {issue.identifier} · {issue.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Milestones" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Milestones</h2>
        {(milestones.data?.data ?? []).length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">
            No shared milestones yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(milestones.data?.data ?? []).map((milestone) => (
              <li
                key={milestone.id}
                className="border-line rounded-[14px] border px-4 py-3"
              >
                <Link
                  href={`${portalBase(projectId)}/milestones/${encodeURIComponent(milestone.id)}`}
                  className="text-fg text-[12.5px] font-medium hover:underline"
                >
                  {milestone.name}
                </Link>
                <p className="text-fg-muted text-[11.5px]">
                  {milestone.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Recent activity" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Recent activity</h2>
        {(activity.data?.items ?? []).length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No activity yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(activity.data?.items ?? []).map((item) => (
              <li
                key={item.id}
                className="border-line rounded-[14px] border px-4 py-3"
              >
                <p className="text-fg text-[12.5px] font-medium">
                  {item.subjectId}
                </p>
                <p className="text-fg-muted text-[11.5px]">
                  {item.kind} · {item.type}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export async function PortalMilestonesData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.listMilestones(access.orgId, projectId, {
    limit: 100,
  })
  if (result.error || !result.data)
    return fail(
      'Milestones could not be loaded',
      'The portal data was unavailable.'
    )
  if (result.data.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No shared milestones yet
      </p>
    )
  return (
    <ul data-slot="portal-milestones" className="flex flex-col gap-2">
      {result.data.data.map((milestone) => (
        <li
          key={milestone.id}
          className="border-line rounded-[14px] border px-4 py-3"
        >
          <Link
            href={`${portalBase(projectId)}/milestones/${encodeURIComponent(milestone.id)}`}
            className="text-fg text-[12.5px] font-medium hover:underline"
          >
            {milestone.name}
          </Link>
          {milestone.description ? (
            <p className="text-fg-muted mt-1 text-[12.5px]">
              {milestone.description}
            </p>
          ) : null}
          <p className="text-fg-muted mt-1 text-[11.5px]">{milestone.status}</p>
        </li>
      ))}
    </ul>
  )
}

export async function PortalMilestoneDetailData({
  access,
  projectId,
  milestoneId,
}: {
  access: PortalAccess
  projectId: string
  milestoneId: string
}) {
  const portal = getPortalClient(access.userId)
  const [milestone, comments] = await Promise.all([
    portal.retrieveMilestone(access.orgId, projectId, milestoneId),
    portal.listMilestoneComments(access.orgId, projectId, milestoneId),
  ])
  if (milestone.error || !milestone.data)
    return fail(
      'Milestone could not be loaded',
      'The portal data was unavailable.'
    )
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="projects-page-title">{milestone.data.name}</h1>
        {milestone.data.description ? (
          <p className="text-fg-muted mt-2 text-[12.5px]">
            {milestone.data.description}
          </p>
        ) : null}
        <p className="text-fg-muted mt-1 text-[11.5px]">
          {milestone.data.status}
        </p>
      </div>
      <section aria-label="Milestone comments" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Comments</h2>
        {(comments.data ?? []).length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No comments yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(comments.data ?? []).map((comment) => (
              <li
                key={comment.id}
                className="border-line rounded-[14px] border px-4 py-3"
              >
                <p className="text-fg text-[12.5px] whitespace-pre-wrap">
                  {comment.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <PortalReplyForm
        endpoint={`/api/portal/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestone.data.id)}/comments`}
        label="Comment on this milestone"
      />
    </div>
  )
}

export async function PortalWorkData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.listIssues(access.orgId, projectId, {
    limit: 100,
  })
  if (result.error || !result.data)
    return fail('Work could not be loaded', 'The portal data was unavailable.')
  if (result.data.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No shared work yet
      </p>
    )
  return (
    <ul data-slot="portal-work" className="flex flex-col gap-2">
      {result.data.data.map((issue) => (
        <li
          key={issue.id}
          className="border-line rounded-[14px] border px-4 py-3"
        >
          <Link
            href={`${portalBase(projectId)}/work/${encodeURIComponent(issue.identifier)}`}
            className="text-fg text-[12.5px] font-medium hover:underline"
          >
            {issue.title}
          </Link>
          <p className="text-fg-muted mt-1 text-[11.5px]">
            {issue.identifier} · {issue.status} · {issue.priority}
          </p>
        </li>
      ))}
    </ul>
  )
}

export async function PortalWorkDetailData({
  access,
  projectId,
  issueRef,
}: {
  access: PortalAccess
  projectId: string
  issueRef: string
}) {
  const portal = getPortalClient(access.userId)
  const [issue, comments] = await Promise.all([
    portal.retrieveIssue(access.orgId, projectId, issueRef),
    portal.listIssueComments(access.orgId, projectId, issueRef),
  ])
  if (issue.error || !issue.data)
    return fail(
      'Work item could not be loaded',
      'The portal data was unavailable.'
    )
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="projects-page-title">{issue.data.title}</h1>
        <p className="text-fg-muted mt-1 text-[11.5px]">
          {issue.data.identifier} · {issue.data.status} · {issue.data.priority}
        </p>
        {issue.data.description ? (
          <p className="text-fg mt-2 text-[12.5px] whitespace-pre-wrap">
            {issue.data.description}
          </p>
        ) : null}
      </div>
      <section aria-label="Work comments" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Comments</h2>
        {(comments.data ?? []).length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No comments yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(comments.data ?? []).map((comment) => (
              <li
                key={comment.id}
                className="border-line rounded-[14px] border px-4 py-3"
              >
                <p className="text-fg text-[12.5px] whitespace-pre-wrap">
                  {comment.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <PortalReplyForm
        endpoint={`/api/portal/${encodeURIComponent(projectId)}/work/${encodeURIComponent(issue.data.identifier)}/comments`}
        label="Comment on this work item"
      />
    </div>
  )
}

export async function PortalFilesData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.listAttachments(access.orgId, projectId, {
    limit: 100,
  })
  if (result.error || !result.data)
    return fail('Files could not be loaded', 'The portal data was unavailable.')
  if (result.data.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No shared files yet
      </p>
    )
  return (
    <ul data-slot="portal-files" className="flex flex-col gap-2">
      {result.data.data.map((file) => (
        <li
          key={file.id}
          className="border-line rounded-[14px] border px-4 py-3"
        >
          <a
            href={file.url}
            target="_blank"
            rel="noreferrer"
            className="text-fg text-[12.5px] font-medium hover:underline"
          >
            {file.name ?? file.url}
          </a>
        </li>
      ))}
    </ul>
  )
}

export async function PortalDiscussionsData({
  access,
  projectId,
  cursor,
}: {
  access: PortalAccess
  projectId: string
  cursor?: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.listDiscussions(access.orgId, projectId, {
    limit: 25,
    startingAfter: cursor,
  })
  if (result.error || !result.data)
    return fail('Posts could not be loaded', 'The portal data was unavailable.')
  if (result.data.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No shared posts yet
      </p>
    )
  return (
    <>
      <ul data-slot="portal-discussions" className="flex flex-col gap-2">
        {result.data.data.map((discussion) => (
          <li key={discussion.id} className="border-line border-b py-4">
            {discussion.legacyTitle ? (
              <p className="text-fg-muted mb-1 text-xs">
                {discussion.legacyTitle}
              </p>
            ) : null}
            <Link
              href={`${portalBase(projectId)}/posts/${encodeURIComponent(discussion.id)}`}
              className="text-fg line-clamp-6 text-sm leading-6 hover:underline"
            >
              {discussion.body}
            </Link>
            {discussion.pinned ? (
              <span className="text-fg-muted ml-2 text-[11.5px]">Pinned</span>
            ) : null}
          </li>
        ))}
      </ul>
      {result.data.has_more ? (
        <Link
          href={`${portalBase(projectId)}/posts?cursor=${encodeURIComponent(result.data.data.at(-1)!.id)}`}
          className="min-h-11 text-sm"
        >
          Load more
        </Link>
      ) : null}
    </>
  )
}

export async function PortalDiscussionDetailData({
  access,
  projectId,
  cursor,
  discussionId,
}: {
  access: PortalAccess
  projectId: string
  cursor?: string
  discussionId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.retrieveDiscussion(
    access.orgId,
    projectId,
    discussionId,
    { startingAfter: cursor }
  )
  if (result.error || !result.data)
    return fail('Post could not be loaded', 'The portal data was unavailable.')
  const { discussion, posts } = result.data
  const members = await loadMemberLabels(access.orgId)
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="sr-only">Post</h1>
        <PortalPostAuthor
          actor={discussion.actor}
          userId={discussion.authorUserId}
          labels={members.labels}
        />
        {discussion.legacyTitle ? (
          <p className="text-fg-muted text-sm">{discussion.legacyTitle}</p>
        ) : null}
        <Markdown
          content={stripMentionTokens(discussion.body)}
          className="text-fg mt-2 text-sm leading-6"
        />
      </div>
      <section aria-label="Post replies" className="flex flex-col gap-2">
        <h2 className="text-fg text-[13px] font-medium">Replies</h2>
        {posts.length === 0 ? (
          <p className="text-fg-muted text-[12.5px]">No replies yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {posts.map((post) => (
              <li key={post.id} className="border-line border-b py-4">
                <PortalPostAuthor
                  actor={post.actor}
                  userId={post.authorUserId}
                  labels={members.labels}
                />
                <Markdown
                  content={stripMentionTokens(post.body)}
                  className="text-fg mt-2 text-sm leading-6"
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      {result.data.repliesHasMore ? (
        <Link
          href={`${portalBase(projectId)}/posts/${encodeURIComponent(discussionId)}?cursor=${encodeURIComponent(posts.at(-1)!.id)}`}
        >
          Load more replies
        </Link>
      ) : null}
      {discussion.locked ? (
        <p role="status">Replies are turned off for this post.</p>
      ) : (
        <PortalReplyForm
          endpoint={`/api/portal/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussion.id)}/posts`}
          label="Reply to this post"
        />
      )}
    </div>
  )
}

export async function PortalTimeData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.getTimeByMilestone(access.orgId, projectId)
  if (result.error || !result.data)
    return fail('Time could not be loaded', 'The portal data was unavailable.')
  if (result.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No time recorded yet
      </p>
    )
  const total = result.data.reduce((sum, row) => sum + row.hours, 0)
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg text-[12.5px]">
        Total <span className="font-semibold">{total.toFixed(1)} hours</span>
      </p>
      <ul data-slot="portal-time" className="flex flex-col gap-2">
        {result.data.map((row) => (
          <li
            key={row.milestoneId ?? 'unassigned'}
            className="border-line flex flex-wrap items-center justify-between gap-2 rounded-[14px] border px-4 py-3"
          >
            <span className="text-fg text-[12.5px] font-medium">
              {row.milestoneName ?? 'Unassigned'}
            </span>
            <span className="text-fg text-[12.5px]">
              {row.hours.toFixed(1)} hours
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export async function PortalInvoicesData({
  access,
  projectId,
}: {
  access: PortalAccess
  projectId: string
}) {
  const portal = getPortalClient(access.userId)
  const result = await portal.listInvoices(access.orgId, projectId)
  if (result.error || !result.data)
    return fail(
      'Invoices could not be loaded',
      'The portal data was unavailable.'
    )
  if (result.data.length === 0)
    return (
      <p className="text-fg-muted py-12 text-center text-[12.5px]">
        No invoices yet
      </p>
    )
  return (
    <ul data-slot="portal-invoices" className="flex flex-col gap-2">
      {result.data.map((invoice) => (
        <li
          key={invoice.invoiceId}
          className="border-line flex flex-wrap items-center justify-between gap-2 rounded-[14px] border px-4 py-3"
        >
          <span className="text-fg text-[12.5px] font-medium">
            {invoice.invoiceId}
          </span>
          <span className="text-fg-muted text-[11.5px]">
            {invoice.status} · {invoice.billedHours.toFixed(1)} hours ·{' '}
            {invoice.entryCount}{' '}
            {invoice.entryCount === 1 ? 'entry' : 'entries'}
          </span>
        </li>
      ))}
    </ul>
  )
}

function PortalPostAuthor({
  actor,
  userId,
  labels,
}: {
  actor?: { kind: string; label?: string; ownerUserId?: string | null } | null
  userId?: string | null
  labels: Readonly<Record<string, string>>
}) {
  return (
    <div className="text-sm">
      <span className="font-medium">
        {actor?.kind === 'agent'
          ? (actor.label ?? 'AI agent')
          : (labels[userId ?? ''] ?? 'Team member')}
      </span>
      {actor?.kind === 'agent' ? (
        <p className="text-fg-muted text-xs">
          Owner: {labels[actor.ownerUserId ?? ''] ?? 'Project owner'}
        </p>
      ) : null}
    </div>
  )
}
