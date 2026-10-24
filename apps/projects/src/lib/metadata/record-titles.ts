import 'server-only'

import type { Metadata } from 'next'
import { cache } from 'react'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

/**
 * Browser titles for record routes. Every record page names the record a
 * person recognizes — the project name, the issue's identifier and title —
 * and never the URL parameter. A failed lookup falls back to the generic
 * noun, so an ID never reaches the tab. Titles read most-specific-first
 * ("Triage · Activity"); the root layout appends "| 876 Projects".
 */
export function recordTitle(record: string, section?: string): string {
  return section ? `${record} · ${section}` : record
}

async function safely<T>(load: () => Promise<T | null>): Promise<T | null> {
  try {
    return await load()
  } catch {
    return null
  }
}

/** Request-cached project name; null when it cannot be loaded. */
export const projectName = cache((projectId: string) =>
  safely(async () => {
    const { orgId } = await requireProjectsContext()
    const result = await projects.projects.retrieve(orgId, projectId)
    return result.data?.name ?? null
  })
)

const issueName = cache((issueRef: string) =>
  safely(async () => {
    const { orgId } = await requireProjectsContext()
    const result = await projects.issues.retrieve(orgId, issueRef)
    return result.data ? `${result.data.identifier} ${result.data.title}` : null
  })
)

const cycleName = cache((cycleId: string) =>
  safely(async () => {
    const { orgId } = await requireProjectsContext()
    const result = await projects.cycles.retrieve(orgId, cycleId)
    if (!result.data) return null
    return result.data.name || `Cycle ${result.data.number}`
  })
)

const milestoneName = cache((milestoneId: string) =>
  safely(async () => {
    const { orgId } = await requireProjectsContext()
    const result = await projects.milestones.retrieve(orgId, milestoneId)
    return result.data?.name ?? null
  })
)

export async function projectMetadata(
  params: Promise<{ projectId: string }>,
  section?: string
): Promise<Metadata> {
  const { projectId } = await params
  const name = await projectName(decodeURIComponent(projectId))
  return { title: recordTitle(name ?? 'Project', section) }
}

export async function issueMetadata(
  params: Promise<{ issueRef: string }>,
  section?: string
): Promise<Metadata> {
  const { issueRef } = await params
  const name = await issueName(decodeURIComponent(issueRef))
  return { title: recordTitle(name ?? 'Issue', section) }
}

export async function cycleMetadata(
  params: Promise<{ cycleId: string }>,
  section?: string
): Promise<Metadata> {
  const { cycleId } = await params
  const name = await cycleName(decodeURIComponent(cycleId))
  return { title: recordTitle(name ?? 'Cycle', section) }
}

export async function milestoneMetadata(
  params: Promise<{ milestoneId: string }>,
  section?: string
): Promise<Metadata> {
  const { milestoneId } = await params
  const name = await milestoneName(decodeURIComponent(milestoneId))
  return { title: recordTitle(name ?? 'Milestone', section) }
}
