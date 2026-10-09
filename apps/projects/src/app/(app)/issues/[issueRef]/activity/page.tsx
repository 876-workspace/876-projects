import { IssueRoutePage } from '../_components/issue-route-page'

export default function IssueActivityPage({
  params,
}: {
  params: Promise<{ issueRef: string }>
}) {
  return <IssueRoutePage params={params} section="activity" />
}
