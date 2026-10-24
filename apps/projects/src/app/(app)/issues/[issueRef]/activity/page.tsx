import { IssueRoutePage } from '../_components/issue-route-page'

export default function IssueActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ issueRef: string }>
  searchParams: Promise<{ cursor?: string }>
}) {
  return (
    <IssueRoutePage
      params={params}
      section="activity"
      searchParams={searchParams}
    />
  )
}
