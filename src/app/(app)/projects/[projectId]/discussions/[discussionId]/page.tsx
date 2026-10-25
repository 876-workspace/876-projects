import { redirect } from 'next/navigation'
export default async function LegacyDiscussion({
  params,
}: {
  params: Promise<{ projectId: string; discussionId: string }>
}) {
  const { projectId, discussionId } = await params
  redirect(
    `/projects/${encodeURIComponent(projectId)}/posts/${encodeURIComponent(discussionId)}`
  )
}
