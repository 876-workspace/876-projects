import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  findProjectManifestPath,
  projectManifestSchema,
  readProjectManifest,
  repoContractFromManifest,
} from './project-manifest.js'

const tempDirs: string[] = []

function makeTempDir(prefix = 'eight76-manifest-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('project manifest (.876/project.json)', () => {
  it('walks up from a nested directory to find and validate .876/project.json', () => {
    const repo = makeTempDir()
    const nested = path.join(repo, 'apps', 'api', 'src')
    fs.mkdirSync(path.join(repo, '.876'), { recursive: true })
    fs.mkdirSync(nested, { recursive: true })
    const manifestPath = path.join(repo, '.876', 'project.json')
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        organization: 'org_00000000000000000000000000000001',
        project: 'PROJ',
        profile: 'standard-development',
      }),
      'utf8'
    )

    expect(findProjectManifestPath(nested)).toBe(manifestPath)
    const result = readProjectManifest(nested)
    expect(result).toEqual({
      status: 'ok',
      path: manifestPath,
      repoRoot: repo,
      manifest: {
        organization: 'org_00000000000000000000000000000001',
        project: 'PROJ',
        profile: 'standard-development',
      },
    })
    expect(repoContractFromManifest(result)).toBe('current')
  })

  it('stops walking up at a .git boundary so unenrolled repos do not inherit a parent manifest', () => {
    const parent = makeTempDir()
    fs.mkdirSync(path.join(parent, '.876'), { recursive: true })
    fs.writeFileSync(
      path.join(parent, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_parent',
        project: 'PARENT',
        profile: 'standard-development',
      }),
      'utf8'
    )

    const childRepo = path.join(parent, 'child-repo')
    const childSub = path.join(childRepo, 'src')
    fs.mkdirSync(path.join(childRepo, '.git'), { recursive: true })
    fs.mkdirSync(childSub, { recursive: true })

    expect(findProjectManifestPath(childSub)).toBeNull()
    const result = readProjectManifest(childSub)
    expect(result).toEqual({ status: 'missing' })
    expect(repoContractFromManifest(result)).toBe('missing')
  })

  it('reports invalid JSON and schema violations (including unexpected fields like version)', () => {
    const repo = makeTempDir()
    fs.mkdirSync(path.join(repo, '.876'), { recursive: true })
    const manifestPath = path.join(repo, '.876', 'project.json')

    fs.writeFileSync(manifestPath, '{ not json', 'utf8')
    const badJson = readProjectManifest(repo)
    expect(badJson.status).toBe('invalid')
    if (badJson.status === 'invalid') {
      expect(badJson.path).toBe(manifestPath)
      expect(badJson.error).toContain('invalid JSON')
    }
    expect(repoContractFromManifest(badJson)).toBe('stale')

    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        organization: 'org_1',
        project: '',
        profile: 'standard-development',
        version: 1,
      }),
      'utf8'
    )
    const badSchema = readProjectManifest(repo)
    expect(badSchema.status).toBe('invalid')
    if (badSchema.status === 'invalid') {
      expect(badSchema.error).toContain('project')
    }
    expect(
      projectManifestSchema.safeParse({
        organization: 'org_1',
        project: 'PROJ',
        profile: 'standard-development',
        version: 1,
      }).success
    ).toBe(false)
  })
})
