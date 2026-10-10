import type {
  API,
  BlockTool,
  BlockToolConstructorOptions,
  InlineTool,
  SanitizerConfig,
} from '@editorjs/editorjs'

/**
 * Minimal spike-only Editor.js tools. Upstream stock tools exist for quote,
 * code, delimiter and table; the sandbox package store is unwritable so the
 * spike reimplements the minimum surface instead of installing them.
 */

export interface SpikeQuoteData {
  text?: string
  attribution?: string
}

export interface SpikeCalloutData {
  tone?: string
  title?: string
  text?: string
}

export interface SpikeCodeData {
  code?: string
  language?: string
  filename?: string
}

export interface SpikeTableData {
  withHeadings?: boolean
  aligns?: string[]
  caption?: string
  rows?: string[][]
}

export interface SpikeImageData {
  url?: string
  alt?: string
  caption?: string
}

export interface SpikeReferenceData {
  targetType?: string
  targetId?: string
  title?: string
  summary?: string
}

export interface SpikeDependencyData {
  targetType?: string
  targetId?: string
  kind?: string
  fallbackTitle?: string
  note?: string
}

export interface SpikeMermaidData {
  source?: string
}

const DOT_ICON =
  '<svg width="17" height="17" viewBox="0 0 17 17"><circle cx="8.5" cy="8.5" r="6.5"/></svg>'

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  readOnly: boolean | undefined,
  editable: boolean
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (editable && !readOnly) node.contentEditable = 'true'
  return node
}

function input(
  value: string,
  placeholder: string,
  readOnly: boolean | undefined
): HTMLInputElement {
  const node = document.createElement('input')
  node.className = 'spike-input'
  node.value = value
  node.placeholder = placeholder
  if (readOnly) node.disabled = true
  return node
}

export class SpikeQuoteTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Quote', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  static get sanitize(): SanitizerConfig {
    return { text: {}, attribution: {} }
  }

  private data: SpikeQuoteData
  private readOnly: boolean | undefined

  constructor({ data, readOnly }: BlockToolConstructorOptions<SpikeQuoteData>) {
    this.data = { text: '', attribution: '', ...data }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-quote'
    const text = el('div', 'spike-quote-text', this.readOnly, true)
    text.innerHTML = this.data.text ?? ''
    const attribution = input(
      this.data.attribution ?? '',
      'Attribution',
      this.readOnly
    )
    wrap.append(text, attribution)
    return wrap
  }

  save(block: HTMLElement): SpikeQuoteData {
    const text = block.querySelector('.spike-quote-text')
    const attribution = block.querySelector('.spike-input')
    return {
      text: text instanceof HTMLElement ? text.innerHTML : '',
      attribution:
        attribution instanceof HTMLInputElement ? attribution.value : '',
    }
  }
}

const CALLOUT_TONES = ['info', 'success', 'warning', 'danger', 'neutral']

export class SpikeCalloutTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Callout', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeCalloutData
  private readOnly: boolean | undefined

  constructor({
    data,
    readOnly,
  }: BlockToolConstructorOptions<SpikeCalloutData>) {
    this.data = { tone: 'info', title: '', text: '', ...data }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-callout'
    wrap.dataset.tone = this.data.tone ?? 'info'
    const tone = document.createElement('select')
    tone.className = 'spike-tone'
    for (const option of CALLOUT_TONES) {
      const node = document.createElement('option')
      node.value = option
      node.textContent = option
      if (option === this.data.tone) node.selected = true
      tone.append(node)
    }
    if (this.readOnly) tone.disabled = true
    tone.addEventListener('change', () => {
      wrap.dataset.tone = tone.value
    })
    const title = input(this.data.title ?? '', 'Title', this.readOnly)
    title.classList.add('spike-title')
    const text = el('div', 'spike-callout-text', this.readOnly, true)
    text.innerHTML = this.data.text ?? ''
    wrap.append(tone, title, text)
    return wrap
  }

  save(block: HTMLElement): SpikeCalloutData {
    const tone = block.querySelector('.spike-tone')
    const title = block.querySelector('.spike-title')
    const text = block.querySelector('.spike-callout-text')
    return {
      tone:
        tone instanceof HTMLSelectElement
          ? tone.value
          : (this.data.tone ?? 'info'),
      title: title instanceof HTMLInputElement ? title.value : '',
      text: text instanceof HTMLElement ? text.innerHTML : '',
    }
  }
}

export class SpikeCodeTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Code', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeCodeData
  private readOnly: boolean | undefined

  constructor({ data, readOnly }: BlockToolConstructorOptions<SpikeCodeData>) {
    this.data = { code: '', language: '', filename: '', ...data }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-code'
    const language = input(this.data.language ?? '', 'Language', this.readOnly)
    language.classList.add('spike-language')
    const filename = input(this.data.filename ?? '', 'Filename', this.readOnly)
    filename.classList.add('spike-filename')
    const code = document.createElement('textarea')
    code.className = 'spike-code-area'
    code.value = this.data.code ?? ''
    if (this.readOnly) code.disabled = true
    wrap.append(language, filename, code)
    return wrap
  }

  save(block: HTMLElement): SpikeCodeData {
    const language = block.querySelector('.spike-language')
    const filename = block.querySelector('.spike-filename')
    const code = block.querySelector('.spike-code-area')
    return {
      code: code instanceof HTMLTextAreaElement ? code.value : '',
      language: language instanceof HTMLInputElement ? language.value : '',
      filename: filename instanceof HTMLInputElement ? filename.value : '',
    }
  }
}

export class SpikeDividerTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Divider', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  render(): HTMLElement {
    const rule = document.createElement('hr')
    rule.className = 'spike-divider'
    return rule
  }

  save(): Record<string, never> {
    return {}
  }
}

export class SpikeTableTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Table', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeTableData
  private readOnly: boolean | undefined

  constructor({ data, readOnly }: BlockToolConstructorOptions<SpikeTableData>) {
    this.data = {
      withHeadings: true,
      aligns: [],
      caption: '',
      rows: [],
      ...data,
    }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-table'
    const caption = input(this.data.caption ?? '', 'Caption', this.readOnly)
    caption.classList.add('spike-caption')
    wrap.append(caption)
    const table = document.createElement('table')
    const rows = this.data.rows?.length ? this.data.rows : [['', '']]
    rows.forEach((cells, rowIndex) => {
      const row = document.createElement('tr')
      cells.forEach((cell) => {
        const tag = rowIndex === 0 && this.data.withHeadings ? 'th' : 'td'
        const node = el(tag, 'spike-cell', this.readOnly, true)
        node.innerHTML = cell
        row.append(node)
      })
      table.append(row)
    })
    wrap.append(table)
    if (!this.readOnly) {
      const addRow = document.createElement('button')
      addRow.type = 'button'
      addRow.textContent = 'Add row'
      addRow.addEventListener('click', () => {
        const first = table.querySelector('tr')
        const width = first?.childElementCount ?? 1
        const row = document.createElement('tr')
        for (let i = 0; i < width; i += 1) {
          row.append(el('td', 'spike-cell', false, true))
        }
        table.append(row)
      })
      wrap.append(addRow)
    }
    return wrap
  }

  save(block: HTMLElement): SpikeTableData {
    const caption = block.querySelector('.spike-caption')
    const rows: string[][] = []
    for (const row of block.querySelectorAll('table tr')) {
      const cells: string[] = []
      for (const cell of row.querySelectorAll('th, td')) {
        cells.push((cell as HTMLElement).innerHTML)
      }
      rows.push(cells)
    }
    return {
      withHeadings: this.data.withHeadings ?? true,
      aligns: this.data.aligns ?? [],
      caption: caption instanceof HTMLInputElement ? caption.value : '',
      rows,
    }
  }
}

export class SpikeImageTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Image', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeImageData
  private readOnly: boolean | undefined

  constructor({ data, readOnly }: BlockToolConstructorOptions<SpikeImageData>) {
    this.data = { url: '', alt: '', caption: '', ...data }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-image'
    const url = input(this.data.url ?? '', 'https://…', this.readOnly)
    url.classList.add('spike-url')
    const alt = input(this.data.alt ?? '', 'Alt text', this.readOnly)
    alt.classList.add('spike-alt')
    const caption = input(this.data.caption ?? '', 'Caption', this.readOnly)
    caption.classList.add('spike-caption')
    const preview = document.createElement('img')
    preview.className = 'spike-preview'
    preview.alt = this.data.alt ?? ''
    if (this.data.url) preview.src = this.data.url
    wrap.append(url, alt, caption, preview)
    return wrap
  }

  save(block: HTMLElement): SpikeImageData {
    const url = block.querySelector('.spike-url')
    const alt = block.querySelector('.spike-alt')
    const caption = block.querySelector('.spike-caption')
    return {
      url: url instanceof HTMLInputElement ? url.value : '',
      alt: alt instanceof HTMLInputElement ? alt.value : '',
      caption: caption instanceof HTMLInputElement ? caption.value : '',
    }
  }
}

export const SPIKE_REFERENCE_TARGETS = [
  'phase',
  'issue',
  'software-entity',
  'run',
] as const

export class SpikeReferenceTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Reference', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeReferenceData
  private readOnly: boolean | undefined

  constructor({
    data,
    readOnly,
  }: BlockToolConstructorOptions<SpikeReferenceData>) {
    this.data = {
      targetType: 'issue',
      targetId: '',
      title: '',
      summary: '',
      ...data,
    }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-reference'
    const targetType = document.createElement('select')
    targetType.className = 'spike-target-type'
    for (const option of SPIKE_REFERENCE_TARGETS) {
      const node = document.createElement('option')
      node.value = option
      node.textContent = option
      if (option === this.data.targetType) node.selected = true
      targetType.append(node)
    }
    if (this.readOnly) targetType.disabled = true
    const targetId = input(this.data.targetId ?? '', 'Target ID', this.readOnly)
    targetId.classList.add('spike-target-id')
    const title = input(this.data.title ?? '', 'Fallback title', this.readOnly)
    title.classList.add('spike-title')
    const summary = input(this.data.summary ?? '', 'Summary', this.readOnly)
    summary.classList.add('spike-summary')
    wrap.append(targetType, targetId, title, summary)
    return wrap
  }

  save(block: HTMLElement): SpikeReferenceData {
    const targetType = block.querySelector('.spike-target-type')
    const targetId = block.querySelector('.spike-target-id')
    const title = block.querySelector('.spike-title')
    const summary = block.querySelector('.spike-summary')
    return {
      targetType:
        targetType instanceof HTMLSelectElement
          ? targetType.value
          : (this.data.targetType ?? 'issue'),
      targetId: targetId instanceof HTMLInputElement ? targetId.value : '',
      title: title instanceof HTMLInputElement ? title.value : '',
      summary: summary instanceof HTMLInputElement ? summary.value : '',
    }
  }

  validate(data: SpikeReferenceData): boolean {
    return (
      (SPIKE_REFERENCE_TARGETS as readonly string[]).includes(
        data.targetType ?? ''
      ) &&
      (data.targetId?.trim().length ?? 0) > 0 &&
      (data.title?.trim().length ?? 0) > 0
    )
  }
}

const SPIKE_DEPENDENCY_KINDS = ['blocks', 'blocked-by', 'relates-to'] as const

export class SpikeDependencyTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Dependency', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeDependencyData
  private readOnly: boolean | undefined

  constructor({
    data,
    readOnly,
  }: BlockToolConstructorOptions<SpikeDependencyData>) {
    this.data = {
      targetType: 'issue',
      targetId: '',
      kind: 'blocked-by',
      fallbackTitle: '',
      note: '',
      ...data,
    }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-dependency'
    const targetType = document.createElement('select')
    targetType.className = 'spike-target-type'
    for (const option of SPIKE_REFERENCE_TARGETS) {
      const node = document.createElement('option')
      node.value = option
      node.textContent = option
      if (option === this.data.targetType) node.selected = true
      targetType.append(node)
    }
    const kind = document.createElement('select')
    kind.className = 'spike-kind'
    for (const option of SPIKE_DEPENDENCY_KINDS) {
      const node = document.createElement('option')
      node.value = option
      node.textContent = option
      if (option === this.data.kind) node.selected = true
      kind.append(node)
    }
    if (this.readOnly) {
      targetType.disabled = true
      kind.disabled = true
    }
    const targetId = input(this.data.targetId ?? '', 'Target ID', this.readOnly)
    targetId.classList.add('spike-target-id')
    const title = input(
      this.data.fallbackTitle ?? '',
      'Fallback title',
      this.readOnly
    )
    title.classList.add('spike-title')
    const note = el('div', 'spike-note', this.readOnly, true)
    note.innerHTML = this.data.note ?? ''
    wrap.append(targetType, kind, targetId, title, note)
    return wrap
  }

  save(block: HTMLElement): SpikeDependencyData {
    const targetType = block.querySelector('.spike-target-type')
    const kind = block.querySelector('.spike-kind')
    const targetId = block.querySelector('.spike-target-id')
    const title = block.querySelector('.spike-title')
    const note = block.querySelector('.spike-note')
    return {
      targetType:
        targetType instanceof HTMLSelectElement
          ? targetType.value
          : (this.data.targetType ?? 'issue'),
      kind:
        kind instanceof HTMLSelectElement
          ? kind.value
          : (this.data.kind ?? 'blocked-by'),
      targetId: targetId instanceof HTMLInputElement ? targetId.value : '',
      fallbackTitle: title instanceof HTMLInputElement ? title.value : '',
      note: note instanceof HTMLElement ? note.innerHTML : '',
    }
  }
}

export class SpikeMermaidTool implements BlockTool {
  static get toolbox(): { title: string; icon: string } {
    return { title: 'Mermaid', icon: DOT_ICON }
  }

  static get isReadOnlySupported(): boolean {
    return true
  }

  private data: SpikeMermaidData
  private readOnly: boolean | undefined

  constructor({
    data,
    readOnly,
  }: BlockToolConstructorOptions<SpikeMermaidData>) {
    this.data = { source: '', ...data }
    this.readOnly = readOnly
  }

  render(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'spike-mermaid'
    const source = document.createElement('textarea')
    source.className = 'spike-source'
    source.value = this.data.source ?? ''
    if (this.readOnly) source.disabled = true
    wrap.append(source)
    return wrap
  }

  save(block: HTMLElement): SpikeMermaidData {
    const source = block.querySelector('.spike-source')
    return {
      source: source instanceof HTMLTextAreaElement ? source.value : '',
    }
  }
}

export class SpikeMentionTool implements InlineTool {
  static get isInline(): boolean {
    return true
  }

  static get title(): string {
    return 'Mention'
  }

  private api: API

  constructor({ api }: { api: API }) {
    this.api = api
  }

  render(): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'spike-mention-button'
    button.textContent = '@'
    return button
  }

  surround(range: Range): void {
    if (!range || range.collapsed) return
    const label = range.toString().trim() || 'Ada'
    const span = document.createElement('span')
    span.className = 'spike-mention'
    span.dataset.userId = 'user_1'
    span.dataset.label = label
    span.textContent = `@${label}`
    range.deleteContents()
    range.insertNode(span)
    this.api.selection.expandToTag(span)
  }

  checkState(): boolean {
    return (
      this.api.selection.findParentTag('SPAN', 'spike-mention') !== undefined
    )
  }
}

export const SPIKE_TOOL_TYPES = [
  'paragraph',
  'header',
  'list',
  'quote',
  'callout',
  'code',
  'divider',
  'table',
  'image',
  'reference',
  'dependency',
  'mermaid',
] as const
