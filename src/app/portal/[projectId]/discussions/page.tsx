import { redirect } from 'next/navigation'
export default async function Legacy({
  params,
}: {
  params: Promise<{ projectId: string; discussionId?: string }>
}) {
  const { projectId, discussionId } = await params
  redirect(
    `/portal/${encodeURIComponent(projectId)}/posts${discussionId ? '/' + encodeURIComponent(discussionId) : ''}`
  )
}
