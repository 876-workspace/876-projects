import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { EnvironmentProvider } from './environment-provider'
import { useInputModality } from './use-environment'
import { useIsCompact, useSizeClass } from './use-size-class'

function Probe() {
  return (
    <span>
      {[useSizeClass(), useInputModality(), String(useIsCompact())].join('|')}
    </span>
  )
}

describe('useSizeClass', () => {
  it('uses the provider hint as its server snapshot', () => {
    const html = renderToString(
      <EnvironmentProvider initial={{ size: 'compact', input: 'touch' }}>
        <Probe />
      </EnvironmentProvider>
    )
    expect(html).toContain('compact|touch|true')
  })

  it('falls back to expanded and pointer outside a provider', () => {
    expect(renderToString(<Probe />)).toContain('expanded|pointer|false')
  })
})
