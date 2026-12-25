'use client'

import { useParams } from 'next/navigation'

import {
  customersOrgHref,
  engagementsListHref,
} from '@/features/customers/data/hrefs'
import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function CustomerRecordNotFound() {
  const { path } = useParams<{ path?: string[] }>()
  const engagement = path?.[0] === 'engagements'
  return (
    <ProjectsResourceNotFound
      resource={engagement ? 'engagement' : 'customer'}
      backHref={engagement ? engagementsListHref() : customersOrgHref()}
    />
  )
}
