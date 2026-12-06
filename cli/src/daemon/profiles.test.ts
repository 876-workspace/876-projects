import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelPolicyRules } from '@876/projects/delegation-policy'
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
  withProfileIdentity,
} from './profiles.js'

describe('profiles configuration and resolution', () => {
  let tempHome: string
  let env: HostEnvironment

  beforeEach(async () => {
    // Root detection must not depend on who runs the suite.
    vi.spyOn(process, 'getuid').mockReturnValue(1000)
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
          effort: 'medium',
          account: 'primary',
          env: { HOME: '/primary' },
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
          effort: 'low',
          account: 'secondary',
          env: { HOME: '/secondary' },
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

    it('launches an explicit model exactly as given with a named profile', () => {
      const resolved = resolveLaunchProfile({
        target: { profile: 'fast', model: 'gemini-4-argon-high' },
        profilesConfig: baseConfig,
        now,
      })
      expect(resolved.profile).toMatchObject({
        harness: 'agy',
        model: 'gemini-4-argon-high',
        account: 'primary',
      })
    })

    it('refuses a model that carries its own effort plus an effort', () => {
      const attempt = () =>
        resolveLaunchProfile({
          target: { profile: 'fast', model: 'gemini-4-argon-high', effort: 'low' },
          profilesConfig: baseConfig,
          now,
        })
      expect(attempt).toThrow(ProfileResolutionError)
      expect(attempt).toThrow(/gemini-4-argon-high.*high.*"low"/s)
      try {
        attempt()
      } catch (error) {
        expect((error as ProfileResolutionError).code).toBe('invalid-model')
      }
    })

    it("applies an explicit effort over the named profile's own effort (PROJ-230)", () => {
      const resolved = resolveLaunchProfile({
        target: { profile: 'deep', effort: 'low' },
        profilesConfig: baseConfig,
        now,
      })
      expect(resolved.profile).toMatchObject({
        harness: 'claude',
        model: 'claude-3-7-sonnet',
        effort: 'low',
      })
      expect(resolved.candidates[0]!.profile.effort).toBe('low')
      expect(baseConfig.profiles.deep!.effort).toBe('high')
    })

    it("refuses an effort the profile's harness cannot take instead of dropping it", () => {
      expect(() =>
        resolveLaunchProfile({
          target: { profile: 'editor', effort: 'high' },
          profilesConfig: {
            profiles: {
              editor: { harness: 'cursor', model: 'auto', access: 'standard' },
            },
          },
          now,
        })
      ).toThrowError(
        'Effort "high" was requested for editor, but cursor does not support effort selection.'
      )
    })

    it('routes by role at a requested effort and drops fallbacks that cannot take it', () => {
      const resolved = resolveLaunchProfile({
        target: { effort: 'low' },
        role: 'implementer',
        profilesByRole: { implementer: ['deep', 'editor', 'fast'] },
        profilesConfig: {
          profiles: {
            ...baseConfig.profiles,
            editor: { harness: 'cursor', model: 'auto', access: 'standard' },
          },
        },
        now,
      })
      expect(resolved.profileName).toBe('deep')
      expect(resolved.profile.effort).toBe('low')
      const names = resolved.candidates.map((candidate) => candidate.name)
      expect(names).not.toContain('editor')
      expect(
        resolved.candidates.every((candidate) => candidate.profile.effort === 'low')
      ).toBe(true)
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

    it('returns the first allowed install for a harness without a model', () => {
      const { candidates } = resolveLaunchProfile({
        target: { harness: 'agy' },
        profilesConfig: baseConfig,
        rules: rules({ denied: [{ model: 'gemini-3.8-flash-high' }] }),
      })
      expect(candidates.map(({ name }) => name)).toEqual(['secondary'])
    })

    it.each([undefined, 'high'])('applies the requested model on each install with effort %s', (effort) => {
      const model = 'requested-model'
      const { candidates } = resolveLaunchProfile({
        target: { harness: 'agy', model, effort },
        profilesConfig: baseConfig,
        rules: rules({ allowed: [{ model }] }),
      })
      expect(candidates).toEqual([
        { name: 'fast', profile: { ...baseConfig.profiles.fast, model, effort: effort ?? 'medium' } },
        { name: 'secondary', profile: { ...baseConfig.profiles.secondary, model, effort: effort ?? 'low' } },
      ])
    })

    it('restricts an explicit account to its matching install', () => {
      const { candidates } = resolveLaunchProfile({
        target: { harness: 'agy', account: 'secondary' },
        profilesConfig: baseConfig,
      })
      expect(candidates).toEqual([
        { name: 'secondary', profile: baseConfig.profiles.secondary },
      ])
      expect(() => resolveLaunchProfile({
        target: { harness: 'agy', account: 'unknown' },
        profilesConfig: baseConfig,
      })).toThrowError(expect.objectContaining({ code: 'profile-not-found' }))
    })

    it('checks a named profile model override against policy', () => {
      const model = 'requested-model'
      const route = resolveLaunchProfile({
        target: { profile: 'deep', model },
        profilesConfig: baseConfig,
        rules: rules({ allowed: [{ model }] }),
      })
      expect(route.profile).toMatchObject({ model, effort: 'high' })
      expect(route.candidates.map(({ name }) => name)).toEqual(['deep'])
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
      expect(resolved.profile.access).toBe('trusted')
      expect(resolved.isAdHoc).toBe(true)
    })

    it('keeps the configured role order for quota ranking', () => {
      const resolved = resolveLaunchProfile({
        role: 'reviewer',
        profilesConfig: baseConfig,
        profilesByRole: { reviewer: ['fast', 'secondary', 'deep'] },
      })
      expect(resolved.candidates.map(({ name }) => name)).toEqual(['fast', 'secondary', 'deep'])
    })

    it('reports when a role has no local profiles', () => {
      expect(() => resolveLaunchProfile({
        role: 'implementer',
        profilesConfig: { profiles: {} },
      })).toThrowError('No matching local profile for role implementer. Add a profile with eight76 profiles add.')
    })

    it('preserves configured role order through SDK resolution', async () => {
      await writeProfilesConfig(env, baseConfig)
      const resolveCatalog = vi.fn().mockResolvedValue({
        data: { model: { familyKey: 'gemini-3.8-flash' } },
      })
      const mockClient = {
        delivery: {
          catalog: { resolve: resolveCatalog },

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
              familyKey:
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

describe('withProfileIdentity', () => {
  const profiles = {
    'agy1-neon': { harness: 'agy', model: 'gemini-4-neon-high', effort: 'high' },
  } as unknown as Record<string, LaunchProfileEntry>

  it('fills harness, model and effort from the named profile', () => {
    expect(withProfileIdentity({ profile: 'agy1-neon' }, profiles)).toEqual({
      profile: 'agy1-neon',
      harness: 'agy',
      model: 'gemini-4-neon-high',
      effort: 'high',
    })
  })

  it('keeps explicit flags and unknown profiles unchanged', () => {
    expect(
      withProfileIdentity({ profile: 'agy1-neon', effort: 'low' }, profiles)
        ?.effort
    ).toBe('low')
    const unknown = { profile: 'nope' }
    expect(withProfileIdentity(unknown, profiles)).toBe(unknown)
  })
})
