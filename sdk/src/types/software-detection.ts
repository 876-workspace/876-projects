import { z } from 'zod'
import { docsEvidenceTrustSchema } from './docs-progressive.js'

export const SOFTWARE_CAPABILITIES = {
  surfaces: ['web-ui', 'mobile-ui', 'desktop-ui', 'cli', 'browser-extension'],
  interfaces: [
    'http-api',
    'graphql-api',
    'grpc-api',
    'sdk',
    'mcp-server',
    'webhooks',
  ],
  runtimes: [
    'server',
    'browser',
    'edge',
    'worker',
    'scheduled-job',
    'serverless-function',
  ],
  messaging: ['event-producer', 'event-consumer', 'queue'],
  data: [
    'relational-database',
    'document-database',
    'cache',
    'object-storage',
    'search-index',
  ],
  distribution: ['library', 'package', 'plugin', 'template'],
  infrastructure: ['infrastructure-as-code', 'containers', 'ci-cd'],
  dataMl: ['pipeline', 'model-training', 'notebook'],
} as const
export const softwareCapabilitySchema = z.enum(
  Object.values(SOFTWARE_CAPABILITIES).flat()
)
export type SoftwareCapability = z.infer<typeof softwareCapabilitySchema>
export const detectionEvidenceSchema = z.strictObject({
  source: z.string().min(1).max(1024),
  confidence: z.enum(['high', 'medium', 'low']),
  trust: docsEvidenceTrustSchema,
  evidence: z.array(z.string().max(300)).max(20),
  detector: z.string().max(100),
  detectorVersion: z.string().max(80),
})
export const softwareDetectionResultSchema = z.strictObject({
  rejectedSuggestions: z.number().int().nonnegative().optional(),
  capabilities: z
    .array(
      detectionEvidenceSchema.extend({ capability: softwareCapabilitySchema })
    )
    .max(100),
  entitySuggestions: z
    .array(detectionEvidenceSchema.extend({ name: z.string().max(160) }))
    .max(50),
  bindingSuggestions: z
    .array(detectionEvidenceSchema.extend({ locator: z.string().max(1024) }))
    .max(100),
  referenceSources: z
    .array(
      detectionEvidenceSchema.extend({
        collector: z.enum(['openapi', '876-error-registry']),
        path: z.string().max(1024),
      })
    )
    .max(20),
})
export type SoftwareDetectionResult = z.infer<
  typeof softwareDetectionResultSchema
>
export type ObservationContext = {
  manifests: Array<{
    path: string
    dependencies: string[]
    language: string | null
    publicExports?: string[]
    binNames?: string[]
  }>
  encounteredPaths: string[]
}
export interface SoftwareDetector {
  key: string
  version: string
  detect(context: ObservationContext): SoftwareDetectionResult
}
