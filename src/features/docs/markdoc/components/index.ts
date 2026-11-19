import type { ComponentType } from 'react'

import { Endpoint, Method, Returns, SideEffects } from './api-tags.js'
import { Attribute, AttributeList, EnumValue } from './attribute-tags.js'
import { CodeBlock, CodeTabs } from './code-tags.js'
import {
  Sequence,
  SequenceStep,
  State,
  StateMachine,
  Transition,
} from './diagram-tags.js'
import { ErrorItem, Errors } from './error-tags.js'
import { Callout, Step, Steps, Tab, Tabs } from './guide-tags.js'
import {
  Decision,
  Entity,
  Rule,
  Source,
  UnderTheHood,
  UsedBy,
  Visibility,
} from './internals-tags.js'
import {
  MarkdocImage,
  MarkdocLink,
  MarkdocPre,
  MarkdocTable,
} from './primitives.js'

export {
  Endpoint,
  Method,
  Returns,
  SideEffects,
  Attribute,
  AttributeList,
  EnumValue,
  CodeBlock,
  CodeTabs,
  Sequence,
  SequenceStep,
  State,
  StateMachine,
  Transition,
  ErrorItem,
  Errors,
  Callout,
  Step,
  Steps,
  Tab,
  Tabs,
  Decision,
  Entity,
  Rule,
  Source,
  UnderTheHood,
  UsedBy,
  Visibility,
  MarkdocImage,
  MarkdocLink,
  MarkdocPre,
  MarkdocTable,
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MarkdocComponentMap = Record<string, ComponentType<any>>

/**
 * Complete React component map covering all 28 allowlisted Markdoc tags from
 * `sdk/src/docs-markdoc/schema.ts` (27 custom tags + built-in `table`) and
 * safe primitive wrappers for links, images, tables, and fenced code blocks.
 */
export const MARKDOC_COMPONENTS: MarkdocComponentMap = {
  Endpoint,
  Method,
  Attribute,
  AttributeList,
  EnumValue,
  Returns,
  Errors,
  ErrorItem,
  CodeTabs,
  CodeBlock,
  Callout,
  Steps,
  Step,
  Tabs,
  Tab,
  Entity,
  StateMachine,
  State,
  Transition,
  SideEffects,
  Rule,
  Source,
  Decision,
  Sequence,
  SequenceStep,
  UnderTheHood,
  UsedBy,
  Visibility,
  a: MarkdocLink,
  img: MarkdocImage,
  table: MarkdocTable,
  pre: MarkdocPre,
}
