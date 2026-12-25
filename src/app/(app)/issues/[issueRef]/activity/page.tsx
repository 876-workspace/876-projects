import type { Metadata } from 'next'
import { issueMetadata } from '@/lib/metadata/record-titles'
import { IssueRoutePage } from '../_components/issue-route-page.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ issueRef: string }>
}): Promise<Metadata> {
  return issueMetadata(params, 'Activity')
}

export default function IssueActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ issueRef: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return (
    <IssueRoutePage
      params={params}
      section="activity"
      searchParams={searchParams}
    />
  )
}
