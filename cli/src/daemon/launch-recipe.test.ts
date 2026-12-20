import { describe, expect, it } from 'vitest'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import { buildDelegatedHarnessCommand } from '../harnesses/command.js'
import { scopedWorkerCommand } from './processes.js'

describe('recipe command', () => {
  for (const profile of Object.values(HARNESS_LAUNCH_PROFILES)) {
    it(`includes the supported launch flags and memory scope for ${profile.id}`, () => {
      if (!profile.fullAccessFlags.length) {
        expect(() =>
          buildDelegatedHarnessCommand(
            {
              taskId: 'fixture',
              briefId: 'brief_fixture',
              harness: profile.id,
              access: 'trusted',
            },
            'Read the Brief.'
          )
        ).toThrow('cannot represent trusted access')
        return
      }
      const command = scopedWorkerCommand(
        buildDelegatedHarnessCommand(
          {
            taskId: 'fixture',
            briefId: 'brief_fixture',
            harness: profile.id,
            access: 'trusted',
          },
          'Read the Brief.'
        ),
        'exec_fixture',
        'system',
        { memoryMaxMb: 2048 }
      )
      expect(command).toContain('--scope')
      expect(command).toContain('MemoryMax=2048M')
      for (const flag of profile.fullAccessFlags)
        expect(command).toContain(flag)
    })
  }
})
