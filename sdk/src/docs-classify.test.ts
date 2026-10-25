import { expect, it } from 'vitest'
import { classifyDocsProject } from './docs-classify.js'
import type { DocsProjectType } from './docs-templates.js'
const fixtures: [DocsProjectType, string, string][] = [
  [
    'web-app',
    'package.json',
    JSON.stringify({ dependencies: { next: '1', express: '1' } }),
  ],
  [
    'service-api',
    'package.json',
    JSON.stringify({ dependencies: { hono: '1' } }),
  ],
  ['library-sdk', 'package.json', JSON.stringify({ exports: './index.js' })],
  [
    'ui-kit',
    'package.json',
    JSON.stringify({
      peerDependencies: { react: '1' },
      files: ['components', 'stories'],
    }),
  ],
  ['cli', 'Cargo.toml', '[dependencies]\nclap = "4"'],
  ['mobile-desktop', 'pubspec.yaml', 'name: mobile'],
  ['game-engine', 'game.uproject', '{}'],
  ['data-pipeline', 'dbt_project.yml', 'name: pipeline'],
  ['infrastructure', 'main.tf', 'resource "thing" {}'],
  ['embedded', 'platformio.ini', '[env:board]'],
]
it.each(fixtures)('classifies %s from manifests', (type, path, content) => {
  expect(classifyDocsProject([{ path, content }]).containers[0]?.type).toBe(
    type
  )
})
it('groups all manifests in each directory and ignores source bodies', () => {
  const profile = classifyDocsProject([
    { path: 'apps/web/package.json', content: '{"dependencies":{"next":"1"}}' },
    { path: 'apps/web/turbo.json', content: '{}' },
    { path: 'src/index.ts', content: 'express' },
    { path: 'package.json', content: '{}' },
  ])
  expect(profile.containers.map((c) => c.path)).toEqual(['.', 'apps/web'])
})
it('uses documented prototype signals and test declarations', () => {
  for (const [pkg, prototype] of [
    [{ version: '0.1.0' }, true],
    [{ version: '0.1.0', scripts: { test: 'vitest' } }, false],
    [{ private: true, files: ['src'] }, true],
    [{ private: true }, false],
  ] as const) {
    expect(
      classifyDocsProject([
        { path: 'package.json', content: JSON.stringify(pkg) },
      ]).containers[0]?.prototype
    ).toBe(prototype)
  }
})
it('is deterministic and tolerates malformed manifests', () => {
  const files = [{ path: 'package.json', content: 'broken' }]
  expect(classifyDocsProject(files)).toEqual(classifyDocsProject(files))
})

it('runtime manifests take precedence over auxiliary Dockerfiles', () => {
  expect(
    classifyDocsProject([
      { path: 'package.json', content: '{"dependencies":{"next":"1"}}' },
      { path: 'Dockerfile', content: 'FROM node' },
    ]).containers[0]?.type
  ).toBe('web-app')
  expect(
    classifyDocsProject([{ path: 'package.json', content: 'null' }])
      .containers[0]?.type
  ).toBe('library-sdk')
})
