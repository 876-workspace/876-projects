import type { Metadata } from 'next'
import { issueMetadata } from '@/lib/metadata/record-titles'
import { IssueRoutePage } from '../_components/issue-route-page.js'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ issueRef: string }>
}): Promise<Metadata> {
  return issueMetadata(params, 'Files')
}

export default function IssueFilesPage({
  params,
}: {
  params: Promise<{ issueRef: string }>
}) {
  return <IssueRoutePage params={params} section="files" />
}
