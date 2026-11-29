'use client'

import type {
  SoftwareEntity,
  SoftwareExample,
  SoftwareExampleInput,
  SoftwareStatement,
  SoftwareStatementPatch,
  SoftwareReviewInput,
  SoftwareBindingReviewInput,
  SoftwareSeedInput,
  SoftwareSeedResult,
} from '@876/projects/contracts'
import { request } from './request.js'

export const softwareClient = {
  seed(projectId: string, input: SoftwareSeedInput) {
    return request<SoftwareSeedResult>(
      `/api/projects/${encodeURIComponent(projectId)}/software/seed`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  review(projectId: string, entityRef: string, input: SoftwareReviewInput) {
    return request<SoftwareEntity>(
      `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entityRef)}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  reviewBinding(
    projectId: string,
    entityRef: string,
    linkId: string,
    input: Omit<SoftwareBindingReviewInput, 'userId'>
  ) {
    return request<{ id: string; freshness: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entityRef)}/bindings/${encodeURIComponent(linkId)}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  updateStatement(
    projectId: string,
    statementId: string,
    input: SoftwareStatementPatch
  ) {
    return request<SoftwareStatement>(
      `/api/projects/${encodeURIComponent(projectId)}/statements/${encodeURIComponent(statementId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  reportProblem(
    projectId: string,
    statementId: string,
    input: { title: string; description: string; expectedRevision: number }
  ) {
    return request<SoftwareStatement>(
      `/api/projects/${encodeURIComponent(projectId)}/statements/${encodeURIComponent(statementId)}/problem`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  createExample(projectId: string, input: SoftwareExampleInput) {
    return request<SoftwareExample>(
      `/api/projects/${encodeURIComponent(projectId)}/examples`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
}
