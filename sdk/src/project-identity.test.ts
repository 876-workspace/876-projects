import { describe, expect, it } from 'vitest'
import {
  projectInitials,
  resolveProjectIdentity,
  classifyProjectIdentity,
  projectIdentityObservationSchema,
} from './project-identity.js'

describe('project identity', () => {
  it.each([
    [['next'], 'application', 'framework'],
    [['express'], 'service', 'framework'],
    [['astro'], 'website', 'framework'],
    [[], 'other', 'initials'],
  ] as const)(
    'classifies bounded manifest signals %j',
    (dependencies, projectType, source) => {
      expect(
        classifyProjectIdentity(
          {
            rootPath: '',
            observedRevision: 'abc',
            entityKinds: [],
            manifests: [
              {
                path: 'package.json',
                dependencies: [...dependencies],
                language: 'TypeScript',
              },
            ],
          },
          100
        )
      ).toMatchObject({
        projectType,
        source,
        detectedAt: 100,
        observedRevision: 'abc',
      })
    }
  )
  it('prefers project-root manifests over unrelated repository apps', () => {
    const observation = projectIdentityObservationSchema.parse({
      rootPath: 'apps/product',
      observedRevision: null,
      entityKinds: [],
      manifests: [
        {
          path: 'package.json',
          dependencies: ['express'],
          language: 'JavaScript',
        },
        {
          path: 'apps/product/package.json',
          dependencies: ['next'],
          language: 'TypeScript',
        },
      ],
    })
    expect(classifyProjectIdentity(observation, 100).projectType).toBe(
      'application'
    )
    expect(
      projectIdentityObservationSchema.safeParse({
        ...observation,
        rootPath: '../outside',
      }).success
    ).toBe(false)
  })
  it.each([
    ['876 Projects', '8P'],
    ['A project', 'AP'],
    ['', '?'],
  ])('uses the full name %s', (name, initials) => {
    expect(projectInitials(name)).toBe(initials)
  })
  it('keeps explicit choice separate from detection and allows reset', () => {
    const detected = {
      ...resolveProjectIdentity(null, null),
      projectType: 'library' as const,
      source: 'type' as const,
      icon: { kind: 'icon' as const, key: 'package' },
    }
    const manual = {
      projectType: 'application' as const,
      iconKey: 'layers' as const,
    }
    expect(resolveProjectIdentity(manual, detected)).toMatchObject({
      source: 'manual',
      manualOverride: true,
      icon: { key: 'layers' },
    })
    expect(resolveProjectIdentity(null, detected)).toEqual(detected)
  })

  it('resolves a stored image before the selected icon', () => {
    const project = { id: 'prj_1', name: 'Console' }
    expect(
      resolveProjectIdentity(
        {
          projectType: 'application',
          iconKey: 'layers',
          imageFileId: 'file_1',
        },
        null,
        project
      ).icon
    ).toEqual({
      kind: 'image',
      alt: 'Console',
      url: '/api/projects/prj_1/logo/file_1',
      fallback: { kind: 'icon', key: 'layers' },
    })
    expect(
      resolveProjectIdentity({ imageFileId: 'file_1' }, null, project).icon
    ).toMatchObject({ kind: 'image', fallback: { kind: 'initials' } })
  })
})
