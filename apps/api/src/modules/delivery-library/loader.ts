import { resolve } from 'node:path'
import { parseDeliveryLibraryYaml as parseYaml } from '@876/projects/delivery-library'

import { GitShaResolver, createGitPinContext } from './git-pin.js'
import {
  DELIVERY_LIBRARY_REPOSITORY_ID,
  DeliveryComponentResource,
  DeliveryLibraryResourceDto,
  DeliveryQualityResource,
  DeliverySkillResource,
  DeliveryStackResource,
  DeliveryStarterProvenance,
  LoadedDeliveryLibrary,
  PinnedLibraryResource,
  PinnedResourceKind,
  assertNoVersionKeys,
  deliveryComponentResourceSchema,
  deliveryQualityResourceSchema,
  deliverySkillFrontmatterSchema,
  deliverySkillResourceSchema,
  deliveryStackResourceSchema,
  deliveryStarterManifestSchema,
  deliveryStarterProvenanceSchema,
} from './types.js'

export const DEFAULT_DELIVERY_LIBRARY_ROOT =
  process.env.PROJECTS_DELIVERY_LIBRARY_ROOT?.trim() ||
  process.env.DELIVERY_LIBRARY_ROOT?.trim() ||
  resolve(import.meta.dirname, '../../../../../delivery-library')

export type LoadDeliveryLibraryOptions = {
  libraryRoot?: string
  repositoryId?: string
  commitShaPin?: string
  gitShaResolver?: GitShaResolver
}

function parseYamlWithoutVersionKeys(rawText: string, relativePath: string): unknown {
  let parsed: unknown
  try {
    parsed = parseYaml(rawText)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Invalid YAML in "${relativePath}": ${message}`)
  }

  assertNoVersionKeys(parsed, relativePath)
  return parsed
}

function parseSkillMarkdown(
  rawText: string,
  expectedKey: string,
  relativePath: string,
): DeliverySkillResource {
  const match = rawText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) {
    throw new Error(`Skill "${relativePath}" is missing required YAML frontmatter`)
  }

  const frontmatterRaw = parseYamlWithoutVersionKeys(match[1], `${relativePath} (frontmatter)`)
  const frontmatter = deliverySkillFrontmatterSchema.parse(frontmatterRaw)
  if (frontmatter.name !== expectedKey) {
    throw new Error(
      `Skill "${relativePath}" frontmatter name "${frontmatter.name}" must match directory "${expectedKey}"`,
    )
  }

  const bodyMarkdown = match[2].trim()
  if (!bodyMarkdown) {
    throw new Error(`Skill "${relativePath}" has empty markdown body`)
  }

  return deliverySkillResourceSchema.parse({
    key: expectedKey,
    name: frontmatter.name,
    description: frontmatter.description,
    bodyMarkdown,
    path: relativePath,
  })
}

function parseQualityMarkdown(
  rawText: string,
  key: string,
  relativePath: string,
): DeliveryQualityResource {
  const bodyMarkdown = rawText.trim()
  if (!bodyMarkdown) {
    throw new Error(`Quality baseline "${relativePath}" is empty`)
  }

  const lines = bodyMarkdown.split(/\r?\n/)
  let title = key
  const paragraphLines: string[] = []
  const checklistItems: string[] = []
  let inCodeFence = false
  let foundHeading = false
  let capturingSummary = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line.startsWith('```')) {
      inCodeFence = !inCodeFence
      continue
    }
    if (inCodeFence) {
      continue
    }

    if (!foundHeading && line.startsWith('# ')) {
      title = line.slice(2).trim() || key
      foundHeading = true
      capturingSummary = true
      continue
    }

    if (capturingSummary) {
      if (!line) {
        if (paragraphLines.length > 0) {
          capturingSummary = false
        }
        continue
      }
      if (line.startsWith('#') || line.startsWith('- ') || line.startsWith('* ')) {
        capturingSummary = false
      } else {
        paragraphLines.push(line)
        continue
      }
    }

    const bulletMatch = line.match(/^[-*]\s+(?:\[[ xX]\]\s+)?(.+)$/)
    if (bulletMatch?.[1]) {
      const itemText = bulletMatch[1].trim()
      if (itemText) {
        checklistItems.push(itemText)
      }
    }
  }

  const summary = paragraphLines.join(' ').trim() || title

  return deliveryQualityResourceSchema.parse({
    key,
    title,
    summary,
    checklistItems,
    bodyMarkdown,
    path: relativePath,
  })
}

function validateCrossReferences(library: Omit<LoadedDeliveryLibrary, 'pinsByPath'>): void {
  for (const starter of Object.values(library.starters)) {
    if (!library.stacks[starter.stack]) {
      throw new Error(
        `Starter "${starter.key}" references missing stack "${starter.stack}"`,
      )
    }
  }
}

export async function loadDeliveryLibrary(
  options: LoadDeliveryLibraryOptions = {},
): Promise<LoadedDeliveryLibrary> {
  const libraryRoot = options.libraryRoot ? resolve(options.libraryRoot) : DEFAULT_DELIVERY_LIBRARY_ROOT
  const repositoryId = options.repositoryId?.trim() || DELIVERY_LIBRARY_REPOSITORY_ID
  const git = await createGitPinContext({
    libraryRoot,
    repositoryId,
    commitShaPin: options.commitShaPin,
    gitShaResolver: options.gitShaResolver,
  })

  const relativeFiles = await git.listRelativeFiles()
  const fileSet = new Set(relativeFiles)

  const stacks: Record<string, DeliveryStackResource> = {}
  const starters: Record<string, DeliveryStarterProvenance> = {}
  const skills: Record<string, DeliverySkillResource> = {}
  const components: Record<string, DeliveryComponentResource> = {}
  const quality: Record<string, DeliveryQualityResource> = {}
  const pinsByPath: Record<string, PinnedLibraryResource> = {}

  for (const relPath of relativeFiles) {
    const stackMatch = relPath.match(/^stacks\/([a-z0-9]+(?:-[a-z0-9]+)*)\.yaml$/)
    if (stackMatch) {
      const key = stackMatch[1]
      const guidePath = `stacks/${key}.md`
      if (!fileSet.has(guidePath)) {
        throw new Error(`Stack "${relPath}" is missing companion markdown "${guidePath}"`)
      }
      const [yamlBytes, mdBytes] = await Promise.all([
        git.readFileBytes(relPath),
        git.readFileBytes(guidePath),
      ])
      const parsed = parseYamlWithoutVersionKeys(yamlBytes.toString('utf8'), relPath)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Stack "${relPath}" must parse to a YAML object`)
      }
      const stack = deliveryStackResourceSchema.parse({
        ...(parsed as Record<string, unknown>),
        path: relPath,
        guidePath,
        guideMarkdown: mdBytes.toString('utf8').trim(),
      })
      if (stack.key !== key) {
        throw new Error(`Stack "${relPath}" key "${stack.key}" must match filename "${key}"`)
      }
      stacks[stack.key] = stack
      pinsByPath[relPath] = await git.pinFile(
        'stack',
        stack.key,
        relPath,
        yamlBytes,
        undefined,
        [{ path: guidePath, bytes: mdBytes }],
      )
      continue
    }

    const starterMatch = relPath.match(/^starters\/([a-z0-9]+(?:-[a-z0-9]+)*)\/starter\.yaml$/)
    if (starterMatch) {
      const key = starterMatch[1]
      const licensePath = `starters/${key}/LICENSE.md`
      if (!fileSet.has(licensePath)) {
        throw new Error(`Starter "${relPath}" is missing required "${licensePath}"`)
      }
      const [yamlBytes, licenseBytes] = await Promise.all([
        git.readFileBytes(relPath),
        git.readFileBytes(licensePath),
      ])
      const parsed = parseYamlWithoutVersionKeys(yamlBytes.toString('utf8'), relPath)
      const manifest = deliveryStarterManifestSchema.parse(parsed)
      if (manifest.key !== key) {
        throw new Error(`Starter "${relPath}" key "${manifest.key}" must match directory "${key}"`)
      }
      const starter = deliveryStarterProvenanceSchema.parse({
        ...manifest,
        path: relPath,
        licensePath,
        licenseMarkdown: licenseBytes.toString('utf8').trim(),
      })
      starters[starter.key] = starter
      pinsByPath[relPath] = await git.pinFile(
        'starter',
        starter.key,
        relPath,
        yamlBytes,
        {
          upstreamSourceUrl: starter.sourceUrl,
          upstreamLicense: starter.license,
          upstreamCommitSha: starter.upstreamCommitSha,
        },
        [{ path: licensePath, bytes: licenseBytes }],
      )
      continue
    }

    const skillMatch = relPath.match(/^skills\/([a-z0-9]+(?:-[a-z0-9]+)*)\/SKILL\.md$/)
    if (skillMatch) {
      const key = skillMatch[1]
      const bytes = await git.readFileBytes(relPath)
      const skill = parseSkillMarkdown(bytes.toString('utf8'), key, relPath)
      skills[skill.key] = skill
      pinsByPath[relPath] = await git.pinFile('skill', skill.key, relPath, bytes)
      continue
    }

    const componentMatch = relPath.match(/^components\/([a-z0-9]+(?:-[a-z0-9]+)*)\.yaml$/)
    if (componentMatch) {
      const key = componentMatch[1]
      const bytes = await git.readFileBytes(relPath)
      const parsed = parseYamlWithoutVersionKeys(bytes.toString('utf8'), relPath)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Component "${relPath}" must parse to a YAML object`)
      }
      const component = deliveryComponentResourceSchema.parse({
        ...(parsed as Record<string, unknown>),
        path: relPath,
      })
      if (component.key !== key) {
        throw new Error(`Component "${relPath}" key "${component.key}" must match filename "${key}"`)
      }
      components[component.key] = component
      pinsByPath[relPath] = await git.pinFile('component', component.key, relPath, bytes)
      continue
    }

    const qualityMatch = relPath.match(/^quality\/([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/)
    if (qualityMatch) {
      const key = qualityMatch[1]
      const bytes = await git.readFileBytes(relPath)
      const item = parseQualityMarkdown(bytes.toString('utf8'), key, relPath)
      quality[item.key] = item
      pinsByPath[relPath] = await git.pinFile('quality', item.key, relPath, bytes)
      continue
    }
  }

  const headCommitSha = git.resolveHeadFallback(pinsByPath)

  const loaded: LoadedDeliveryLibrary = {
    repositoryId,
    libraryRoot,
    headCommitSha,
    stacks,
    starters,
    skills,
    components,
    quality,
    pinsByPath,
  }

  validateCrossReferences(loaded)
  return loaded
}

function getRequiredPin(
  library: LoadedDeliveryLibrary,
  path: string,
  label: string,
): PinnedLibraryResource {
  const pin = library.pinsByPath[path]
  if (!pin) {
    throw new Error(`Missing git pin for ${label} at "${path}"`)
  }
  return pin
}

export function toDeliveryLibraryResourceDtos(
  library: LoadedDeliveryLibrary,
  kind?: PinnedResourceKind,
): DeliveryLibraryResourceDto[] {
  const items: DeliveryLibraryResourceDto[] = []

  const pushPin = (title: string, summary: string, path: string): void => {
    const pin = getRequiredPin(library, path, path)
    if (kind && pin.kind !== kind) {
      return
    }
    items.push({
      kind: pin.kind,
      key: pin.key,
      title,
      summary,
      path: pin.path,
      commitSha: pin.commitSha,
      checksum: pin.checksum,
      sourceRepositoryId: pin.sourceRepositoryId,
      ...(pin.upstreamSourceUrl ? { upstreamSourceUrl: pin.upstreamSourceUrl } : {}),
      ...(pin.upstreamLicense ? { upstreamLicense: pin.upstreamLicense } : {}),
      ...(pin.upstreamCommitSha ? { upstreamCommitSha: pin.upstreamCommitSha } : {}),
    })
  }

  for (const key of Object.keys(library.stacks).sort()) {
    const stack = library.stacks[key]
    pushPin(stack.name, stack.summary, stack.path)
  }
  for (const key of Object.keys(library.starters).sort()) {
    const starter = library.starters[key]
    pushPin(starter.name, starter.summary, starter.path)
  }
  for (const key of Object.keys(library.skills).sort()) {
    const skill = library.skills[key]
    pushPin(skill.name, skill.description, skill.path)
  }
  for (const key of Object.keys(library.components).sort()) {
    const component = library.components[key]
    pushPin(component.name, component.summary, component.path)
  }
  for (const key of Object.keys(library.quality).sort()) {
    const item = library.quality[key]
    pushPin(item.title, item.summary, item.path)
  }

  return items
}
