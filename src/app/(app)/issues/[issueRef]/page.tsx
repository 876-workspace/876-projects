import type { Metadata } from 'next'
import { issueMetadata } from '@/lib/metadata/record-titles'

import { IssueRoutePage } from './_components/issue-route-page.js'

type Props = {
  params: Promise<{ issueRef: string }>
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ issueRef: string }>
}): Promise<Metadata> {
  return issueMetadata(params)
}

export default async function IssueDetailPage({ params }: Props) {
  return <IssueRoutePage params={params} section="overview" />
}
