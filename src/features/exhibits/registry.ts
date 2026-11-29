import type { RichDocBlock } from '@876/projects/richdoc'
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

export type UpgradeableType =
  | 'exhibit'
  | 'architecture'
  | 'timeline'
  | 'implementation-sequence'
  | 'comparison'
  | 'decision'
  | 'risk'
  | 'assumption'
  | 'acceptance-criteria'
  | 'verification'
  | 'change-summary'
  | 'before-after'
  | 'api-sample'

type DataOf<T extends UpgradeableType> = Extract<
  RichDocBlock,
  { type: T }
>['data']
type View = ComponentType<{ data: unknown; blockId?: string }>

/**
 * One lazy chunk entry per block type. The cast lives here only: each
 * loader is checked against its own data type before being widened.
 */
function view<T extends UpgradeableType>(
  _type: T,
  load: () => Promise<{
    default: ComponentType<{ data: DataOf<T>; blockId?: string }>
  }>
): LazyExoticComponent<View> {
  return lazy(load) as unknown as LazyExoticComponent<View>
}

function named<T extends UpgradeableType, K extends string>(
  type: T,
  load: () => Promise<
    Record<K, ComponentType<{ data: DataOf<T>; blockId?: string }>>
  >,
  key: K
) {
  return view(type, async () => ({ default: (await load())[key] }))
}

export const BLOCK_VIEWS: Record<UpgradeableType, LazyExoticComponent<View>> = {
  exhibit: view('exhibit', () => import('./renderers/exhibit.js')),
  architecture: view('architecture', () => import('./blocks/architecture.js')),
  timeline: view('timeline', () => import('./blocks/timeline.js')),
  'implementation-sequence': view(
    'implementation-sequence',
    () => import('./blocks/sequence.js')
  ),
  comparison: view('comparison', () => import('./blocks/comparison.js')),
  decision: named(
    'decision',
    () => import('./blocks/judgement.js'),
    'DecisionBlock'
  ),
  risk: named('risk', () => import('./blocks/judgement.js'), 'RiskBlock'),
  assumption: named(
    'assumption',
    () => import('./blocks/judgement.js'),
    'AssumptionBlock'
  ),
  'acceptance-criteria': named(
    'acceptance-criteria',
    () => import('./blocks/checks.js'),
    'AcceptanceCriteriaBlock'
  ),
  verification: named(
    'verification',
    () => import('./blocks/checks.js'),
    'VerificationBlock'
  ),
  'change-summary': named(
    'change-summary',
    () => import('./blocks/changes.js'),
    'ChangeSummaryBlock'
  ),
  'before-after': named(
    'before-after',
    () => import('./blocks/changes.js'),
    'BeforeAfterBlock'
  ),
  'api-sample': view('api-sample', () => import('./blocks/api-sample.js')),
}

export const UPGRADEABLE_TYPES = Object.keys(BLOCK_VIEWS) as UpgradeableType[]

export function isUpgradeable(type: string): type is UpgradeableType {
  return Object.hasOwn(BLOCK_VIEWS, type)
}
