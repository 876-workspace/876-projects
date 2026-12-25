import { describe, expect, it } from 'vitest'
import {
  createBucketMap,
  inferWindowKind,
  SEED_BUCKET_ROWS,
  suggestedPings,
  suspectBucketPairs,
  windowKindFromMinutes,
} from './buckets.js'
import { isRouteSuspended } from './route-suspension.js'
import type { AgentRouteHealth } from '@876/projects/route-health'

describe('quota buckets', () => {
  it('maps sibling Claude models together and Argon into Gemini', () => {
    const buckets = createBucketMap()
    expect(buckets.bucketOf('agy', 'claude-sonnet-5-5-high')).toBe('claude')
    expect(buckets.bucketOf('agy', 'claude-opus-5-5')).toBe('claude')
    expect(buckets.bucketOf('agy', 'gemini-4-argon-high')).toBe('gemini')
    expect(buckets.bucketOf('agy', 'gemini-3.8-flash-low')).toBe('gemini')
    expect(buckets.bucketOf('unlisted', 'model')).toBe('unlisted')
  })

  it('parses the seed and lists the suggested ping of each bucket', () => {
    expect(SEED_BUCKET_ROWS).toHaveLength(5)
    expect(suggestedPings(createBucketMap(), 'agy')).toEqual([
      { bucket: 'gemini', model: 'gemini-4-hydrogen-low' },
      { bucket: 'claude', model: 'claude-sonnet-5-5-low' },
    ])
    expect(suggestedPings(createBucketMap(), 'claude')).toEqual([
      { bucket: 'claude', model: 'claude-haiku-5-5', effort: 'low' },
    ])
    expect(suggestedPings(createBucketMap(), 'opencode')).toEqual([])
    expect(suggestedPings(createBucketMap(), 'grok')).toEqual([])
    expect(createBucketMap().bucketOf('grok', null)).toBe('grok')
  })

  it('accepts open bucket/window names and gives overrides precedence', () => {
    const buckets = createBucketMap([
      {
        harness: 'agy',
        models: ['claude-*'],
        bucket: 'pool-x',
        windows: [{ kind: '900m', minutes: 900 }],
      },
    ])
    expect(buckets.bucketOf('agy', 'claude-opus-5-5')).toBe('pool-x')
    expect(buckets.windowsOf('agy', 'pool-x')).toEqual([
      { kind: '900m', minutes: 900 },
    ])
    expect([300, 10080, 90].map(windowKindFromMinutes)).toEqual([
      'five_hour',
      'weekly',
      '90m',
    ])
  })

  it('suspends Opus after Sonnet on one account, while leaving Argon and other accounts free', () => {
    const routes = [
      {
        harnessKey: 'agy',
        accountRef: 'agy2',
        model: null,
        bucket: 'claude',
        status: 'suspended',
        reason: 'quota',
        resetAt: 200,
      },
    ] as AgentRouteHealth[]
    expect(
      isRouteSuspended('agy', 'agy2', 'claude-opus-5-5', routes, 100).suspended
    ).toBe(true)
    expect(
      isRouteSuspended('agy', 'agy3', 'claude-opus-5-5', routes, 100).suspended
    ).toBe(false)
    expect(
      isRouteSuspended('agy', 'agy2', 'gemini-4-argon-high', routes, 100)
        .suspended
    ).toBe(false)
    expect(
      isRouteSuspended('agy', 'agy2', 'claude-opus-5-5', routes, 200).suspended
    ).toBe(false)
  })

  it('scopes auth to the entire account with no reset', () => {
    const routes = [
      {
        harnessKey: 'agy',
        accountRef: 'agy2',
        model: null,
        bucket: null,
        status: 'suspended',
        reason: 'auth',
        resetAt: null,
      },
    ] as AgentRouteHealth[]
    expect(
      isRouteSuspended('agy', 'agy2', 'gemini-4-argon-high', routes, 100)
        .suspended
    ).toBe(true)
    expect(
      isRouteSuspended('agy', 'agy3', 'gemini-4-argon-high', routes, 100)
        .suspended
    ).toBe(false)
  })

  it('infers the shortest fitting window and only reports suspicious equal resets', () => {
    const buckets = createBucketMap()
    expect(
      inferWindowKind(buckets.windowsOf('agy', 'claude'), 300 * 60)
    ).toEqual({ kind: 'five_hour', inferred: true })
    expect(
      inferWindowKind(buckets.windowsOf('agy', 'claude'), 300 * 60 + 1)
    ).toEqual({ kind: 'weekly', inferred: true })
    expect(
      suspectBucketPairs([
        { bucket: 'claude', resetsAt: 100 },
        { bucket: 'argon', resetsAt: 102 },
        { bucket: 'gemini', resetsAt: 105 },
      ])
    ).toEqual([['claude', 'argon']])
    expect(buckets.bucketOf('agy', 'gemini-4-argon-high')).toBe('gemini')
  })
})
