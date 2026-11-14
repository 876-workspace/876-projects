'use client'

import { useRef, useState } from 'react'
import type { z } from 'zod'
import {
  PLAN_DOCUMENT_KINDS,
  type PlanDocumentKind,
  type planDocumentSummarySchema,
} from '@876/projects/contracts'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import { plansClient } from '@/lib/client/plans'
import { Markdown } from '@/components/ui/components/markdown'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

const KIND_LABELS: Record<PlanDocumentKind, string> = {
  runbook: 'Runbook',
  guidance: 'Guidance',
  research: 'Research',
  verification: 'Verification',
  reference: 'Reference',
  other: 'Other file',
}

type DocumentSummary = z.infer<typeof planDocumentSummarySchema>

function DocumentRow({
  projectId,
  planId,
  document,
}: {
  projectId: string
  planId: string
  document: DocumentSummary
}) {
  const pending = useRef(false)
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof plansClient.documents.get>
  > | null>(null)

  return (
    <details
      id={document.id}
      onToggle={async (event) => {
        if (!event.currentTarget.open || pending.current || result?.data) return
        pending.current = true
        try {
          setResult(
            await plansClient.documents.get(projectId, planId, document.path)
          )
        } finally {
          pending.current = false
        }
      }}
    >
      <summary className="focus-visible:outline-info cursor-pointer rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-2">
        <span className="text-fg font-medium break-words">
          {document.title}
        </span>
        <span className="text-fg-muted text-caption block break-all">
          {document.path}
        </span>
      </summary>
      <div className="min-w-0 py-2" aria-busy={result === null}>
        {result?.error ? (
          <ProjectsNotice title={result.error.message} />
        ) : result?.data ? (
          result.data.body.length === 0 ? (
            <p className="text-fg-muted">This file is empty.</p>
          ) : document.path.toLowerCase().endsWith('.md') ? (
            <Markdown content={normalizeDocumentNewlines(result.data.body)} />
          ) : (
            <pre className="text-fg-body text-caption overflow-x-auto break-words whitespace-pre-wrap">
              {result.data.body}
            </pre>
          )
        ) : (
          <ProjectsSkeleton className="h-24" />
        )}
      </div>
    </details>
  )
}

export function PlanDocuments({
  projectId,
  planId,
  documents,
}: {
  projectId: string
  planId: string
  documents: DocumentSummary[]
}) {
  if (documents.length === 0) return null
  return (
    <section aria-label="Documents">
      <h2 className="text-fg mb-2 font-medium">Documents</h2>
      <div className="flex flex-col gap-4">
        {PLAN_DOCUMENT_KINDS.map((kind) => {
          const rows = documents.filter((document) => document.kind === kind)
          if (rows.length === 0) return null
          return (
            <div key={kind}>
              <h3 className="text-fg-muted text-caption mb-1 font-medium">
                {KIND_LABELS[kind]}
              </h3>
              <ul>
                {rows.map((document) => (
                  <li key={document.id}>
                    <DocumentRow
                      projectId={projectId}
                      planId={planId}
                      document={document}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}
