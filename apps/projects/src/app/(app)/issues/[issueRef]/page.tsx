import type { Metadata } from 'next'

import { IssueRoutePage } from './_components/issue-route-page'

type Props = {
  params: Promise<{ issueRef: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { issueRef } = await params
  return { title: decodeURIComponent(issueRef).toUpperCase() }
}

export default async function IssueDetailPage({ params }: Props) {
  return <IssueRoutePage params={params} section="overview" />
}
