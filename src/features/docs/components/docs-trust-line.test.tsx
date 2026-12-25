import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  docsRuleStatusVocabulary,
  docsUnitStatusVocabulary,
} from '@876/projects/docs-vocabulary'

import { DocsTrustLine } from './docs-trust-line.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const verifiedAt = 1_700_000_000

describe('DocsTrustLine', () => {
  it('renders the verified phrase with a date in the reader’s locale and no time', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE')
    const { container } = render(
      <DocsTrustLine
        status="verified"
        confidence="observed"
        verifiedAt={verifiedAt}
        kind="feature"
      />
    )
    const date = new Date(verifiedAt * 1000).toLocaleDateString('de-DE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
    expect(screen.getByTestId('docs-trust-line').textContent).toBe(
      `Checked against the code on ${date}`
    )
    expect(
      screen.getByTitle(docsUnitStatusVocabulary.verified.definition)
    ).toBeInTheDocument()
    expect(container.querySelector('time')).toHaveTextContent(date)
    expect(container.querySelector('time')?.textContent).not.toMatch(/\d:\d/)
  })

  it('adds the undefined business-rule phrase and definition after confidence', () => {
    render(
      <DocsTrustLine
        status="draft"
        confidence="inferred"
        verifiedAt={null}
        kind="business-rule"
        ruleStatus="undefined"
      />
    )
    expect(screen.getByTestId('docs-trust-line').textContent).toBe(
      'Not yet checked against the code · Written from indirect evidence · Nobody decided this'
    )
    expect(screen.getByText('Nobody decided this')).toHaveAttribute(
      'title',
      docsRuleStatusVocabulary.undefined.definition
    )
  })

  it.each([
    ['business-rule', undefined],
    ['business-rule', 'observed'],
    ['business-rule', 'specified'],
    ['feature', 'undefined'],
  ] as const)(
    'does not confuse %s status %s with an undefined business rule',
    (kind, ruleStatus) => {
      render(
        <DocsTrustLine
          status="draft"
          confidence="observed"
          verifiedAt={null}
          kind={kind}
          ruleStatus={ruleStatus}
        />
      )
      expect(screen.queryByText('Nobody decided this')).toBeNull()
    }
  )

  it('does not invent a verification date when the evidence has none', () => {
    const { container } = render(
      <DocsTrustLine
        status="verified"
        confidence="observed"
        verifiedAt={null}
        kind="feature"
      />
    )
    expect(screen.getByTestId('docs-trust-line')).toHaveTextContent(
      'Checked against the code on —'
    )
    expect(container.querySelector('time')).toBeNull()
  })
})
