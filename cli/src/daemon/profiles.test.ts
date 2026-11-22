import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelPolicyRules } from '@876/projects/delegation-policy'
import type { AgentRouteHealth } from '@876/projects/route-health'
import type { HostEnvironment } from '../env.js'
import {
  addProfile,
  checkSecretLookingEnv,
  getProfile,
  listProfiles,
  readProfilesConfig,
  removeProfile,
  resolveLaunchProfile,
  resolveProfileWithSdk,
  writeProfilesConfig,
  type LaunchProfileEntry,
  ProfileResolutionError,
  type LaunchProfilesConfig,
} from './profiles.js'

describe('profiles configuration and resolution', () => {
  let tempHome: string
  let env: HostEnvironment

  beforeEach(async () => {
    tempHome = await mkdtemp(join(tmpdir(), '876-profiles-test-'))
    env = {
      homeDir: tempHome,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    await rm(tempHome, { recursive: true, force: true })
  })

  describe('CRUD operations & file permissions', () => {
    it('returns empty profiles config when file does not exist', async () => {
      const config = await readProfilesConfig(env)
      expect(config).toEqual({ profiles: {} })
    })

    it('writes profiles with 0600 mode and reads them back', async () => {
      const config: LaunchProfilesConfig = {
        profiles: {
          fast: {
            harness: 'agy',
            model: 'gemini-3.8-flash-high',
            access: 'standard',
          },
        },
      }
      await writeProfilesConfig(env, config)
      const filePath = join(tempHome, '.876', 'profiles.json')
      const fileStat = await stat(filePath)
      // On linux/mac, mode contains 0o600
      expect(fileStat.mode & 0o777).toBe(0o600)

      const readBack = await readProfilesConfig(env)
      expect(readBack.profiles.fast?.model).toBe('gemini-3.8-flash-high')
    })

    it('adds, lists, gets and removes profiles', async () => {
      const entry: LaunchProfileEntry = {
        harness: 'claude',
        model: 'claude-3-7-sonnet',
        effort: 'high',
        access: 'trusted',
      }
      const warnings = await addProfile(env, 'deep', entry)
      expect(warnings).toEqual([])

      const listed = await listProfiles(env)
      expect(Object.keys(listed)).toEqual(['deep'])
      expect(listed.deep).toEqual(entry)

      const single = await getProfile(env, 'deep')
      expect(single).toEqual(entry)

      const removed = await removeProfile(env, 'deep')
      expect(removed).toBe(true)

      const afterRemove = await getProfile(env, 'deep')
      expect(afterRemove).toBeNull()

      expect(await removeProfile(env, 'nonexistent')).toBe(false)
    })

    it('warns on secret-looking env values', async () => {
      const secretEnv = {
        NORMAL_VAR: 'production',
        ANTHROPIC_API_KEY: 'sk-ant-api03-verylongsecretvalue1234567890',
        TOKEN_VAL:
          'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDcSemACt8x4iTMCda8Yhe3iZaWbvV5XKSTbuAn0M',
      }
      const warnings = checkSecretLookingEnv(secretEnv)
      expect(warnings.length).toBe(2)
      expect(warnings[0]).toContain('ANTHROPIC_API_KEY')
      expect(warnings[1]).toContain('TOKEN_VAL')
    })
  })

  describe('resolveLaunchProfile', () => {
    const baseConfig: LaunchProfilesConfig = {
      profiles: {
        fast: {
          harness: 'agy',
          model: 'gemini-3.8-flash-high',
          access: 'standard',
        },
        deep: {
          harness: 'claude',
          model: 'claude-3-7-sonnet',
          effort: 'high',
          access: 'standard',
        },
        secondary: {
          harness: 'agy',
          model: 'gemini-4-argon-high',
          access: 'standard',
        },
      },
    }

    const now = 1762640000

    it('resolves explicit target.profile when healthy', () => {
      const resolved = resolveLaunchProfile({
        target: { profile: 'fast' },
        profilesConfig: baseConfig,
        now,
      })
      expect(resolved.profileName).toBe('fast')
      expect(resolved.profile.model).toBe('gemini-3.8-flash-high')
      expect(resolved.isAdHoc).toBe(false)
    })

    it('throws verbatim error when explicit target.profile is not found', () => {
      expect(() =>
        resolveLaunchProfile({
          target: { profile: 'missing' },
          profilesConfig: baseConfig,
          now,
        })
      ).toThrowError(
        'No launch profile named "missing" on this machine. Available: fast, deep, secondary. Add one with eight76 profiles add.'
      )
    })

    it('throws verbatim error when explicit target.profile is suspended', () => {
      const suspendedRoutes: AgentRouteHealth[] = [
        {
          id: 'arth_1',
          scopeKey: 'agy|*|gemini-3.8-flash-high',
          harnessKey: 'agy',
          accountRef: null,
          model: 'gemini-3.8-flash-high',
          bucket: null,
          status: 'suspended',
          reason: 'quota',
          resetAt: now + 3600,
          detail: 'Quota exhausted',
          observedAt: now,
          observedByExecutionId: null,
          createdAt: now,
          updatedAt: now,
        },
      ]

      const resetTime = new Date((now + 3600) * 1000)
        .toISOString()
        .replace('.000Z', 'Z')

      expect(() =>
        resolveLaunchProfile({
          target: { profile: 'fast' },
          role: 'implementer',
          profilesConfig: baseConfig,
          profilesByRole: { implementer: ['fast', 'deep'] },
          suspendedRoutes,
          now,
        })
      ).toThrowError(
        `Route agy|*|gemini-3.8-flash-high is suspended until ${resetTime} (quota). Next healthy profile: deep. Delegate without a target to use it, or wait for the reset.`
      )
    })

    it('names the account and explains login re-check when a route has an auth suspension', () => {
      const authSuspended: AgentRouteHealth[] = [
        {
          id: 'arth_auth',
          scopeKey: 'codex|codex-sol|*',
          harnessKey: 'codex',
          accountRef: 'codex-sol',
          model: null,
          bucket: null,
          status: 'suspended',
          reason: 'auth',
          resetAt: null,
          detail: 'Not logged in',
          observedAt: now,
          observedByExecutionId: null,
          createdAt: now,
          updatedAt: now,
        },
      ]
      const codexConfig: LaunchProfilesConfig = {
        profiles: {
          'codex-sol': {
            harness: 'codex',
            account: 'codex-sol',
            model: 'gpt-6.2-sol',
            access: 'standard',
          },
        },
      }
      expect(() =>
        resolveLaunchProfile({
          target: { profile: 'codex-sol' },
          profilesConfig: codexConfig,
          suspendedRoutes: authSuspended,
          now,
        })
      ).toThrowError(
        /codex-sol signed out.*next launch re-checks login and clears the suspension/
      )
      expect(() =>
        resolveLaunchProfile({
          role: 'implementer',
          profilesConfig: codexConfig,
          profilesByRole: { implementer: ['codex-sol'] },
          suspendedRoutes: authSuspended,
          now,
        })
      ).toThrowError(
        /Sign in to codex-sol \(next launch re-checks login and clears the suspension\)/
      )
    })

    it('resolves target.harness to first local matching profile', () => {
      const resolved = resolveLaunchProfile({
        target: { harness: 'claude' },
        profilesConfig: baseConfig,
        now,
      })
      expect(resolved.profileName).toBe('deep')
      expect(resolved.profile.harness).toBe('claude')
      expect(resolved.isAdHoc).toBe(false)
    })

    const rules = (over: Partial<ModelPolicyRules>): ModelPolicyRules => ({
      allowed: [],
      denied: [],
      sizeLimits: [],
      ...over,
    })

    it('skips a denied candidate profile and picks the next allowed one', () => {
      const resolved = resolveLaunchProfile({
        role: 'implementer',
        profilesConfig: baseConfig,
        profilesByRole: { implementer: ['fast', 'deep'] },
        rules: rules({ denied: [{ harness: 'agy' }] }),
        now,
      })
      expect(resolved.profileName).toBe('deep')
    })

    it('skips a candidate whose model is over the Brief size limit', () => {
      const resolved = resolveLaunchProfile({
        role: 'implementer',
        profilesConfig: baseConfig,
        profilesByRole: { implementer: ['fast', 'deep'] },
        rules: rules({
          sizeLimits: [
            {
              selector: { model: 'gemini-3.8-flash-high' },
              maxSize: 'small',
            },
          ],
        }),
        briefSize: 'large',
        now,
      })
      expect(resolved.profileName).toBe('deep')
    })

    it('fails with route-unavailable and the exact message when no candidate remains', () => {
      expect.assertions(2)
      try {
        resolveLaunchProfile({
          role: 'implementer',
          profilesConfig: baseConfig,
          profilesByRole: { implementer: ['fast', 'deep'] },
          rules: rules({ allowed: [{ harness: 'codex' }] }),
          now,
        })
      } catch (error) {
        expect((error as ProfileResolutionError).code).toBe('route-unavailable')
        expect((error as Error).message).toBe(
          'No allowed model route for this Brief. Allowed: codex.'
        )
      }
    })

    it('applies a family size limit to a profile through the catalog family', () => {
      const resolved = resolveLaunchProfile({
        role: 'implementer',
        profilesConfig: baseConfig,
        profilesByRole: { implementer: ['fast', 'deep'] },
        rules: rules({
          sizeLimits: [
            { selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' },
          ],
        }),
        modelFamilies: { 'gemini-3.8-flash-high': 'gemini-3.8-flash' },
        briefSize: 'large',
        now,
      })
      expect(resolved.profileName).toBe('deep')
      // Without the family the same rule cannot match, which is the gap being closed.
      expect(
        resolveLaunchProfile({
          role: 'implementer',
          profilesConfig: baseConfig,
          profilesByRole: { implementer: ['fast', 'deep'] },
          rules: rules({
            sizeLimits: [
              { selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' },
            ],
          }),
          briefSize: 'large',
          now,
        }).profileName
      ).toBe('fast')
    })

    it('reports the suspended route, not a policy failure, when the allowed route is suspended', () => {
      expect.assertions(1)
      try {
        resolveLaunchProfile({
          role: 'implementer',
          profilesConfig: baseConfig,
          profilesByRole: { implementer: ['fast', 'deep'] },
          rules: rules({ allowed: [{ model: 'gemini-3.8-flash-high' }] }),
          suspendedRoutes: [
            {
              id: 'arth_1',
              scopeKey: 'agy|*|gemini-3.8-flash-high',
              harnessKey: 'agy',
              accountRef: null,
              model: 'gemini-3.8-flash-high',
              bucket: null,
              status: 'suspended',
              reason: 'quota',
              resetAt: now + 3600,
              detail: null,
              observedAt: now,
              observedByExecutionId: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
          now,
        })
      } catch (error) {
        expect((error as ProfileResolutionError).code).toBe('no-healthy-route')
      }
    })

    it('does not filter when no rules are given', () => {
      const resolved = resolveLaunchProfile({
        role: 'implementer',
        profilesConfig: baseConfig,
        profilesByRole: { implementer: ['fast', 'deep'] },
        now,
      })
      expect(resolved.profileName).toBe('fast')
    })

    it('resolves target.harness to ad-hoc profile when no local profile matches', () => {
      const resolved = resolveLaunchProfile({
        target: { harness: 'codex', model: 'gpt-6-astra' },
        profilesConfig: baseConfig,
        now,
      })
      expect(resolved.profileName).toBe('adhoc-codex')
      expect(resolved.profile.harness).toBe('codex')
      expect(resolved.profile.model).toBe('gpt-6-astra')
      expect(resolved.isAdHoc).toBe(true)
    })

    it('resolves no target using profilesByRole order, skipping suspended routes', () => {
      const suspendedRoutes: AgentRouteHealth[] = [
        {
          id: 'arth_1',
          scopeKey: 'agy|*|gemini-3.8-flash-high',
          harnessKey: 'agy',
          accountRef: null,
          model: 'gemini-3.8-flash-high',
          bucket: null,
          status: 'suspended',
          reason: 'quota',
          resetAt: now + 3600,
          detail: 'Rate limited',
          observedAt: now,
          observedByExecutionId: null,
          createdAt: now,
          updatedAt: now,
        },
      ]

      // profilesByRole.reviewer prefers 'fast', then 'secondary', then 'deep'
      // 'fast' is suspended -> skips to 'secondary'
      const resolved = resolveLaunchProfile({
        role: 'reviewer',
        profilesConfig: baseConfig,
        profilesByRole: {
          reviewer: ['fast', 'secondary', 'deep'],
        },
        suspendedRoutes,
        now,
      })
      expect(resolved.profileName).toBe('secondary')
      expect(resolved.profile.model).toBe('gemini-4-argon-high')
    })

    it('allows suspended route if resetAt is in the past', () => {
      const expiredSuspension: AgentRouteHealth[] = [
        {
          id: 'arth_1',
          scopeKey: 'agy|*|gemini-3.8-flash-high',
          harnessKey: 'agy',
          accountRef: null,
          model: 'gemini-3.8-flash-high',
          bucket: null,
          status: 'suspended',
          reason: 'quota',
          resetAt: now - 10, // expired 10 seconds ago
          detail: 'Old quota limit',
          observedAt: now - 3600,
          observedByExecutionId: null,
          createdAt: now - 3600,
          updatedAt: now - 3600,
        },
      ]

      const resolved = resolveLaunchProfile({
        target: { profile: 'fast' },
        profilesConfig: baseConfig,
        suspendedRoutes: expiredSuspension,
        now,
      })
      expect(resolved.profileName).toBe('fast')
    })

    it('throws verbatim error when no healthy route exists', () => {
      const suspendedRoutes: AgentRouteHealth[] = [
        {
          id: 'arth_1',
          scopeKey: 'agy|*|gemini-3.8-flash-high',
          harnessKey: 'agy',
          accountRef: null,
          model: 'gemini-3.8-flash-high',
          bucket: null,
          status: 'suspended',
          reason: 'quota',
          resetAt: now + 7200,
          detail: 'Quota',
          observedAt: now,
          observedByExecutionId: null,
          createdAt: now,
          updatedAt: now,
        },
      ]

      const emptyConfig: LaunchProfilesConfig = {
        profiles: {
          fast: {
            harness: 'agy',
            model: 'gemini-3.8-flash-high',
            access: 'standard',
          },
        },
      }

      const earliestReset = new Date((now + 7200) * 1000)
        .toISOString()
        .replace('.000Z', 'Z')

      expect(() =>
        resolveLaunchProfile({
          role: 'implementer',
          profilesConfig: emptyConfig,
          profilesByRole: { implementer: ['fast'] },
          suspendedRoutes,
          now,
        })
      ).toThrowError(
        `No healthy route for role implementer: agy/gemini-3.8-flash-high (quota). Wait for ${earliestReset} or add a profile with eight76 profiles add.`
      )
    })

    it('works with resolveProfileWithSdk querying route health via SDK', async () => {
      await writeProfilesConfig(env, baseConfig)
      const resolveCatalog = vi.fn().mockResolvedValue({
        data: { model: { family: 'gemini-3.8-flash' } },
      })
      const mockClient = {
        delivery: {
          catalog: { resolve: resolveCatalog },
          fleet: {
            retrieve: async () => ({
              data: {
                suspendedRoutes: [
                  {
                    id: 'arth_1',
                    scopeKey: 'agy|*|gemini-3.8-flash-high',
                    harnessKey: 'agy',
                    accountRef: null,
                    model: 'gemini-3.8-flash-high',
                    bucket: null,
                    status: 'suspended' as const,
                    reason: 'quota' as const,
                    resetAt: now + 3600,
                    detail: 'Rate limit',
                    observedAt: now,
                    observedByExecutionId: null,
                    createdAt: now,
                    updatedAt: now,
                  },
                ],
              },
            }),
          },
        },
      }

      const result = await resolveProfileWithSdk(env, mockClient, 'org_1', {
        role: 'implementer',
        policy: {
          profilesByRole: { implementer: ['fast', 'deep'] },
        },
        now,
      })

      // Resolution preserves candidate order; the shared preflight decides availability.
      expect(result.profileName).toBe('fast')
      expect(result.candidates.map((candidate) => candidate.name)).toEqual(['fast', 'deep', 'secondary'])
      // No rule uses a family, so the catalog is not asked.
      expect(resolveCatalog).not.toHaveBeenCalled()
    })

    it('asks the catalog for the family of each profile model when a rule uses a family', async () => {
      await writeProfilesConfig(env, baseConfig)
      const resolveCatalog = vi.fn(
        async (_org: string, input: { modelKey?: string | null }) => ({
          data: {
            model: {
              family:
                input.modelKey === 'gemini-3.8-flash-high'
                  ? 'gemini-3.8-flash'
                  : null,
            },
          },
        })
      )
      const client = {
        delivery: {
          catalog: { resolve: resolveCatalog },
          fleet: { retrieve: async () => ({ data: { suspendedRoutes: [] } }) },
        },
      }
      const result = await resolveProfileWithSdk(env, client, 'org_1', {
        role: 'implementer',
        policy: { profilesByRole: { implementer: ['fast', 'deep'] } },
        rules: {
          allowed: [],
          denied: [],
          sizeLimits: [
            { selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' },
          ],
        },
        briefSize: 'large',
        now,
      })
      expect(resolveCatalog).toHaveBeenCalledWith('org_1', {
        modelKey: 'gemini-3.8-flash-high',
      })
      expect(result.profileName).toBe('deep')
    })
  })
})
