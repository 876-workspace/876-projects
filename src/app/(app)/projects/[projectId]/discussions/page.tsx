import { redirect } from 'next/navigation'
export default async function LegacyDiscussions({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  redirect(`/projects/${encodeURIComponent(projectId)}/posts`)
}
