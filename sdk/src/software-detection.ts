import {
  softwareDetectionResultSchema,
  type ObservationContext,
  type SoftwareCapability,
  type SoftwareDetector,
  type SoftwareDetectionResult,
} from './types/software-detection.js'
import type { DocsArchetype } from './docs-archetypes.js'

const dependencies: Record<string, readonly SoftwareCapability[]> = {
  next: ['web-ui', 'http-api', 'server'],
  react: ['web-ui', 'browser'],
  'react-native': ['mobile-ui'],
  express: ['http-api', 'server'],
  fastify: ['http-api', 'server'],
  fastapi: ['http-api', 'server'],
  '@prisma/client': ['relational-database'],
  pg: ['relational-database'],
  '@modelcontextprotocol/server': ['mcp-server', 'server'],
  '@modelcontextprotocol/sdk': ['mcp-server'],
  bullmq: ['queue', 'worker'],
  'node-cron': ['scheduled-job'],
  commander: ['cli'],
  '@storybook/react': ['web-ui'],
  '@aws-sdk/client-s3': ['object-storage'],
  redis: ['cache'],
}

export const manifestDetector: SoftwareDetector = {
  key: 'package-manifests',
  version: '2',
  detect(context) {
    return {
      capabilities: context.manifests.flatMap((manifest) => [
        ...manifest.dependencies.flatMap((dependency) =>
          (dependencies[dependency] ?? []).map((capability) => ({
            capability,
            source: manifest.path,
            confidence:
              dependency === 'next' && capability === 'http-api'
                ? ('low' as const)
                : dependency === 'next' && capability === 'server'
                  ? ('medium' as const)
                  : dependency === 'express' && capability === 'http-api'
                    ? ('medium' as const)
                    : ('high' as const),
            trust: 'client-observed' as const,
            evidence: [`dependency:${dependency}`],
            detector: this.key,
            detectorVersion: this.version,
          }))
        ),
        ...(manifest.publicExports?.length
          ? ['sdk' as const, 'library' as const].map((capability) => ({
              capability,
              source: manifest.path,
              confidence: 'high' as const,
              trust: 'client-observed' as const,
              evidence: ['Declared public package exports.'],
              detector: this.key,
              detectorVersion: this.version,
            }))
          : []),
        ...(manifest.binNames?.length
          ? [
              {
                capability: 'cli' as const,
                source: manifest.path,
                confidence: 'high' as const,
                trust: 'client-observed' as const,
                evidence: ['Declared executable entry points.'],
                detector: this.key,
                detectorVersion: this.version,
              },
            ]
          : []),
      ]),
      entitySuggestions: [],
      bindingSuggestions: [],
      referenceSources: [],
    }
  },
}

export const contractEntryDetector: SoftwareDetector = {
  key: 'encountered-contracts',
  version: '2',
  detect(context) {
    const referenceSources = context.encounteredPaths
      .flatMap((path) => {
        const collector =
          /(?:^|\/)(?:openapi|swagger)(?:\.[a-z0-9-]+)?\.(?:json|ya?ml)$/i.test(
            path
          )
            ? ('openapi' as const)
            : /(?:^|\/)(?:errors|error-registry)\.ts$/.test(path) ||
                /(?:^|\/)packages\/core\/src\/lib\/errors\/(?!index\.ts$|helpers\.ts$)[a-z-]+\.ts$/.test(
                  path
                )
              ? ('876-error-registry' as const)
              : null
        return collector
          ? [
              {
                collector,
                path,
                source: path,
                confidence: 'medium' as const,
                trust: 'client-observed' as const,
                evidence: [
                  'Known contract entry name; collection must validate contents.',
                ],
                detector: this.key,
                detectorVersion: this.version,
              },
            ]
          : []
      })
      .slice(0, 20)
    return {
      capabilities: [],
      entitySuggestions: [],
      bindingSuggestions: [],
      referenceSources,
    }
  },
}

export function detectSoftware(
  context: ObservationContext,
  detectors: readonly SoftwareDetector[] = [
    manifestDetector,
    contractEntryDetector,
  ]
): SoftwareDetectionResult {
  if (context.manifests.length > 10 || context.encounteredPaths.length > 200)
    throw new Error('Software observation exceeds its bounds.')
  const keys = new Set<string>()
  const result: SoftwareDetectionResult = {
    capabilities: [],
    entitySuggestions: [],
    bindingSuggestions: [],
    referenceSources: [],
  }
  for (const detector of detectors) {
    if (keys.has(detector.key))
      throw new Error(`Duplicate detector: ${detector.key}`)
    keys.add(detector.key)
    const observed = softwareDetectionResultSchema.parse(
      detector.detect(context)
    )
    result.capabilities.push(...observed.capabilities)
    const accepted = observed.entitySuggestions.filter((item) =>
      isSemanticEntityName(item.name)
    )
    if (observed.entitySuggestions.length !== accepted.length)
      result.rejectedSuggestions =
        (result.rejectedSuggestions ?? 0) +
        observed.entitySuggestions.length -
        accepted.length
    result.entitySuggestions.push(...accepted)
    result.bindingSuggestions.push(...observed.bindingSuggestions)
    result.referenceSources.push(...observed.referenceSources)
  }
  result.capabilities = [
    ...new Map(
      result.capabilities.map((item) => [item.capability, item])
    ).values(),
  ]
  return softwareDetectionResultSchema.parse(result)
}

export function archetypesForCapabilities(
  capabilities: readonly SoftwareCapability[]
): DocsArchetype[] {
  const selected = new Set(capabilities)
  const result: DocsArchetype[] = []
  if (
    selected.has('web-ui') ||
    selected.has('mobile-ui') ||
    selected.has('browser')
  )
    result.push('ui-first')
  if (
    selected.has('http-api') ||
    selected.has('graphql-api') ||
    selected.has('grpc-api') ||
    selected.has('webhooks')
  )
    result.push('api-first')
  if (
    ['server', 'worker', 'scheduled-job', 'relational-database', 'queue'].some(
      (key) => selected.has(key as SoftwareCapability)
    )
  )
    result.push('service')
  if (selected.has('sdk') || selected.has('library') || selected.has('package'))
    result.push('sdk')
  if (selected.has('cli') || selected.has('mcp-server')) result.push('cli')
  if (selected.has('desktop-ui')) result.push('desktop')
  return result
}

export function isSemanticEntityName(name: string): boolean {
  return (
    !/[/\\]|\.(?:tsx?|jsx?|py)$/.test(name) &&
    !/^(?:utils?|helpers?|middleware|components?|routes?|src|lib|app|packages?)$/i.test(
      name.trim()
    )
  )
}
