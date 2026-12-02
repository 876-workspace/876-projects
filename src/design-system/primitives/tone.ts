/**
 * The seven app tones (D06) and the semantic names that point at them. Any
 * component colours itself by writing `data-tone` and reading `--tone`,
 * `--tone-fg`, `--tone-soft`, `--tone-line` and `--tone-tint`, which
 * `theme/components.css` sets once for every name below.
 */
const TONES = [
  'blue',
  'violet',
  'pink',
  'green',
  'amber',
  'teal',
  'slate',
] as const

type Tone = (typeof TONES)[number]

/** Meaning-first names: pink is bad, green good, amber at risk, blue data. */
const TONE_ALIASES = {
  positive: 'green',
  negative: 'pink',
  warning: 'amber',
  info: 'blue',
  neutral: 'slate',
} as const satisfies Record<string, Tone>

type ToneAlias = keyof typeof TONE_ALIASES

/** A tone or one of its semantic aliases: what `tone` props accept. */
type ToneName = Tone | ToneAlias

/** Categorical series order for charts: blue, violet, teal, green, amber, pink, slate. */
const CHART_TONES = [
  'blue',
  'violet',
  'teal',
  'green',
  'amber',
  'pink',
  'slate',
] as const satisfies readonly Tone[]

function resolveTone(name: ToneName): Tone {
  return name in TONE_ALIASES ? TONE_ALIASES[name as ToneAlias] : (name as Tone)
}

/** The tone of the n-th categorical series, wrapping after seven. */
function chartTone(index: number): Tone {
  return CHART_TONES[
    ((index % CHART_TONES.length) + CHART_TONES.length) % CHART_TONES.length
  ]!
}

export { CHART_TONES, TONE_ALIASES, TONES, chartTone, resolveTone }
export type { Tone, ToneAlias, ToneName }
