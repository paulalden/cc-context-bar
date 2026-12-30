import type { On, RenderElement, SessionContextBreakdown } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { breakdown } from './fixture'

const FULLSCREEN = { columns: 100, rows: 40, isFullscreen: true }

const PROPS = {
  hasSurvey: false,
  isCollapsed: false,
  isWorking: false,
  maxRows: 20,
  bodyColumns: 100,
  scroll: { offset: 0, bodyRows: 20 },
  view: {},
}

type Usage = { breakdown?: SessionContextBreakdown; isBroken?: boolean; isStoreBusy?: boolean; asked?: unknown; command?: unknown; logs?: unknown[] }
type Dollar = Parameters<Parameters<typeof test>[1] extends infer B ? Extract<B, (...a: never[]) => unknown> : never>[0]

// Answers what the mod asks of the engine. `usage` can be changed as a test goes.
// With no `store`, nothing can be read from it or saved.
function engine(on: On, usage: Usage, store: Record<string, unknown> | null = {}) {
  on('store.get', (_, e) => {
    if (!store || usage.isStoreBusy) throw new Error('no store')
    return { value: store[e.key] as never }
  })
  on('store.set', (_, e) => {
    if (!store) throw new Error('no store')
    store[e.key] = e.value
    return { value: undefined }
  })
  on('command.register', (_, e) => {
    usage.command = e
    return { value: { command: 'context-bar' } }
  })
  on('session.usage', (_, e) => {
    usage.asked = e
    if (usage.isBroken) throw new Error('no usage')
    return { value: { context: { window: 200_000, breakdown: usage.breakdown }, rateLimits: [] } as never }
  })
  on('ui.log', (_, e) => {
    usage.logs = [...(usage.logs ?? []), e]
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
}

const start = ($: Dollar) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

// The row above the prompt, as a list of its elements and what each says.
async function drawn($: Dollar, target: object = {}) {
  const ui = await $.ui.mount({ plugin: 'context-bar', component: 'AbovePrompt', surface: 'desktop', props: PROPS, ...target } as never)
  const all: { type: string; props: Record<string, any>; hover?: Record<string, any>; text: string }[] = []
  const walk = (node: unknown): string => {
    if (typeof node !== 'object' || node === null) return node === undefined || node === null ? '' : String(node)
    if (Array.isArray(node)) return node.map(walk).join('')
    const { type, props, hover, children } = node as RenderElement & Record<string, any>
    const entry = { type, props: props ?? {}, hover: hover ?? props?.hover, text: '' }
    all.push(entry)
    entry.text = walk(children ?? [])
    return entry.text
  }
  walk(await ui.drawn())
  await ui.unmount()
  const texts = all.filter(n => n.type === 'Text').map(n => n.text)
  return { all, texts, total: texts.find(t => t.startsWith('context ')) }
}

const SURFACES = [
  { surface: 'terminal', canHover: false },
  { surface: 'terminal', canHover: true, viewport: FULLSCREEN },
  { surface: 'terminal', canHover: false, viewport: { ...FULLSCREEN, isFullscreen: false } },
  { surface: 'desktop', canHover: true },
  { surface: 'vscode', canHover: true },
  { surface: 'mobile', canHover: false },
]

for (const { canHover, ...target } of SURFACES) {
  test(`${target.surface}${target.viewport ? `, ${target.viewport.isFullscreen ? '' : 'not '}fullscreen` : ''}: the bar, its labels and its panels`, async ($, on) => {
    engine(on, { breakdown: breakdown() })
    await start($)
    const { all, texts, total } = await drawn($, target)

    expect(total).toBe('context 80k of 200k (40%)')
    // Sizes sit in the labels only where no panel can open to give them.
    expect(texts).toContain(canHover ? 'system prompt' : 'system prompt 1.0k')
    expect(texts.includes('free')).toBe(canHover)
    expect(texts.includes('reserved')).toBe(canHover)
    expect(texts.includes('30k · 15%')).toBe(canHover)
    expect(texts.includes('500 · under 1%')).toBe(canHover)
    if (canHover) {
      const at = texts.indexOf('Gmail (2 tools)')
      expect(texts.slice(at, at + 4)).toEqual(['Gmail (2 tools)', '28k', 'Dropbox (1 tool)', '12k'])
      expect(texts).toContain('mcp tools  Tools from your connected services')
    }
    expect(texts.join()).not.toMatch(/Slack|deferred/)
    // Nothing waits for a pointer that can't come.
    expect(all.some(n => n.props.display === 'none' || n.hover)).toBe(canHover)
  })
}

test('an app draws each section at its share of the bar, in its own colour', async ($, on) => {
  engine(on, { breakdown: breakdown() })
  await start($)
  const { all } = await drawn($, { surface: 'mobile' })
  const bar = all.filter(n => n.props.backgroundColor).map(n => [n.props.width ?? n.props.flexGrow, n.props.backgroundColor])
  expect(bar).toEqual([
    ['1%', '#7b98d1'],
    ['20%', '#9680f5'],
    ['1%', '#a3c585'],
    ['3%', '#dfc073'],
    ['1%', '#dd9dbd'],
    ['15%', '#c96f4f'],
    [1, '#8a8f9840'],
    ['10%', '#7d8494'],
  ])
})

test('with a pointer, a section fades until it is the one lit', async ($, on) => {
  engine(on, { breakdown: breakdown() })
  await start($)
  const { all } = await drawn($)
  const at = all.findIndex(n => n.props.width === '20%')
  expect(all[at]?.hover).toEqual({ backgroundColor: '#9680f540' })
  expect(all[at + 1]?.hover).toEqual({ scope: 'mcp_tools', backgroundColor: '#9680f5' })
  // The empty bar has nothing to fade.
  const empty = all.find(n => n.props.flexGrow === 1 && n.props.backgroundColor)
  expect(empty?.hover).toEqual({ backgroundColor: '#8a8f9840' })
})

const LINE = /^[━─┄]+$/
const barOf = (all: Awaited<ReturnType<typeof drawn>>['all']) =>
  all.filter(n => n.type === 'Text' && LINE.test(n.text)).map(n => [n.text[0], n.text.length, n.props.color])

test('a terminal draws each section at its share, in its own colour', async ($, on) => {
  engine(on, { breakdown: breakdown() })
  await start($)
  // 126 columns, less the total's 25 and a gap: a bar of 100.
  const { all } = await drawn($, { surface: 'terminal', props: { ...PROPS, bodyColumns: 126 } })
  expect(barOf(all)).toEqual([
    ['━', 1, '#7b98d1'],
    ['━', 20, '#9680f5'],
    ['━', 1, '#a3c585'],
    ['━', 3, '#dfc073'],
    ['━', 1, '#dd9dbd'],
    ['━', 15, '#c96f4f'],
    ['─', 49, '#565b69'],
    ['┄', 10, '#565b69'],
  ])
})

test('a narrow terminal shortens the total before the bar, then leaves the bar out', async ($, on) => {
  engine(on, { breakdown: breakdown({ totalTokens: 170_000 }) })
  await start($)
  const at = async (bodyColumns: number) => {
    const { all, texts } = await drawn($, { surface: 'terminal', props: { ...PROPS, bodyColumns } })
    const length = barOf(all).reduce((sum, [, n]) => sum + Number(n), 0)
    return [texts.find(t => t.includes(' of ')), length > 0]
  }
  expect(await at(57)).toEqual(['context 170k of 200k (85%), summarised at 180k', true])
  expect(await at(56)).toEqual(['context 170k of 200k (85%)', true])
  expect(await at(37)).toEqual(['context 170k of 200k (85%)', true])
  expect(await at(36)).toEqual(['170k of 200k', true])
  expect(await at(22)).toEqual(['170k of 200k', false])
})

const SCOPES = [
  'system_prompt', 'mcp_tools', 'custom_agents', 'memory_files', 'skills', 'messages', 'free_space', 'autocompact_buffer',
]

for (const surface of ['desktop', 'terminal']) {
  test(`${surface}: the pointer opens the labels, and each section its own panel`, async ($, on) => {
    engine(on, { breakdown: breakdown() })
    await start($)
    const { all, texts } = await drawn($, { surface, viewport: FULLSCREEN })

    const hidden = all.filter(n => n.type === 'Box' && n.props.display === 'none' && n.props.position !== 'absolute')
    expect(hidden.map(n => [n.hover, n.text.includes('Tools from your connected services')])).toEqual([
      ...SCOPES.map(scope => [{ scope, display: 'flex' }, scope === 'mcp_tools']),
      [{ display: 'flex' }, false], // the labels: anywhere on the bar
    ])
    // A label lights with its section, and its sign has a bright copy over the faded one.
    expect(all.find(n => n.text === 'skills' && n.hover?.dimColor === false)?.hover?.scope).toBe('skills')
    expect(all.some(n => n.type === 'Box' && n.text === '●●skills' && n.hover?.scope === 'skills')).toBe(true)
    const copies = all.filter(n => n.props.position === 'absolute' && n.text === '●').map(n => n.hover)
    expect(copies).toContainEqual({ scope: 'skills', display: 'flex' })
    const lit = all.findIndex(n => n.props.position === 'absolute' && n.hover?.scope === 'skills')
    expect(all[lit + 1]?.props.color).toBe('#dd9dbd')
    expect(texts).toContain(surface === 'terminal' ? '─' : '○') // free, as its part of the bar looks
    expect(all.some(n => n.text === '●' && n.hover?.dimColor === true)).toBe(true)
  })
}

for (const bodyColumns of [50, 100, 200]) {
  test(`a terminal of ${bodyColumns} columns: labels above a bar that fits`, async ($, on) => {
    engine(on, { breakdown: breakdown() })
    await start($)
    const { texts, total = '' } = await drawn($, { surface: 'terminal', props: { ...PROPS, bodyColumns } })
    const line = texts.filter(t => /^[━─┄]+$/.test(t)).join('')
    expect(line).toMatch(/^━+─+┄+$/)
    expect(line.length + 1 + total.length).toBe(bodyColumns)
    expect(texts.indexOf('system prompt 1.0k')).toBeLessThan(texts.findIndex(t => t.startsWith('━')))
  })
}

test('a panel says how many items it leaves out, at any size', async ($, on) => {
  engine(on, { breakdown: breakdown() })
  await start($)
  const more = async (bodyColumns: number, maxRows: number) =>
    (await drawn($, { props: { ...PROPS, bodyColumns, maxRows } })).texts.filter(t => /^and \d+ more$/.test(t))
  expect(await more(100, 20)).toEqual(['and 25 more'])
  expect(await more(200, 20)).toEqual([])
  expect(await more(160, 20)).toEqual(['and 5 more'])
  // The labels take one row at 100 columns and two at 60, so a panel there gets one fewer.
  expect(await more(100, 10)).toContain('and 37 more')
  expect(await more(60, 10)).toContain('and 42 more')
  // Too short for any: the heading and the count alone.
  expect(await more(100, 5)).toContain('and 45 more')
})

test('the total warns near a compaction, or near the end when there is none', async ($, on) => {
  const usage: Usage = {}
  engine(on, usage)
  const totalAt = async (totalTokens: number, autoCompactThreshold?: number) => {
    usage.breakdown = breakdown({ totalTokens, autoCompactThreshold })
    await start($)
    const { all } = await drawn($)
    const found = all.find(n => n.type === 'Text' && n.text.startsWith('context '))
    return [found?.text, found?.props.color]
  }
  expect(await totalAt(143_000, 180_000)).toEqual(['context 143k of 200k (72%)', undefined])
  expect(await totalAt(144_000, 180_000)).toEqual(['context 144k of 200k (72%), summarised at 180k', 'warning'])
  expect(await totalAt(159_000)).toEqual(['context 159k of 200k (80%)', undefined])
  expect(await totalAt(160_000)).toEqual(['context 160k of 200k (80%)', 'warning'])
})

test('a survey, or no figures yet, leaves the row to the engine', async ($, on) => {
  const usage: Usage = {}
  engine(on, usage)
  await start($)
  expect((await drawn($)).texts).toEqual(['engine'])
  usage.breakdown = breakdown()
  await start($)
  expect((await drawn($)).total).toBeDefined()
  expect((await drawn($, { props: { ...PROPS, hasSurvey: true } })).texts).toEqual(['engine'])
})

test('/context-bar hides the bar, shows it, and says so', async ($, on) => {
  const store: Record<string, unknown> = {}
  engine(on, { breakdown: breakdown() }, store)
  await start($)
  const toggle = () => $.command.run({ command: 'context-bar', args: '' } as never)
  expect(await toggle()).toMatchObject({ text: 'Context bar hidden. /context-bar shows it again.' })
  expect((await drawn($)).total).toBeUndefined()
  expect(store).toEqual({ isHidden: true })
  expect(await toggle()).toMatchObject({ text: 'Context bar shown.' })
  expect((await drawn($)).total).toBeDefined()
  expect(store).toEqual({ isHidden: false })
})

test('the command is registered by name, and the quick kind of figures asked for', async ($, on) => {
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  await start($)
  expect(usage.command).toMatchObject({ name: 'context-bar', description: 'Hide or show the context bar' })
  expect(usage.asked).toMatchObject({ breakdown: 'summary' })
})

test('a choice that cannot be saved still holds, and says so', async ($, on) => {
  engine(on, { breakdown: breakdown() }, null)
  await start($)
  expect((await drawn($)).total).toBeDefined()
  expect(await $.command.run({ command: 'context-bar', args: '' } as never)).toMatchObject({
    text: 'Context bar hidden. /context-bar shows it again. This could not be saved, so it lasts for this session only.',
  })
  expect((await drawn($)).total).toBeUndefined()
})

test('a choice that could not be read is asked for again in the next conversation', async ($, on) => {
  const clock = mock.clock(on)
  const usage: Usage = { breakdown: breakdown(), isStoreBusy: true }
  engine(on, usage, { isHidden: true })
  on('session.load', () => ({ skip: 'on hold' }))
  await start($)
  expect((await drawn($)).total).toBeDefined()
  expect(usage.logs).toMatchObject([{ text: expect.stringContaining('whether the bar is hidden'), to: 'debug' }])
  usage.isStoreBusy = false
  await $.session.load({ messages: [] })
  await clock.advance(1_000)
  expect((await drawn($)).total).toBeUndefined()
})

test('a new session starts with the choice kept in the store', async ($, on) => {
  engine(on, { breakdown: breakdown() }, { isHidden: true })
  await start($)
  expect((await drawn($)).total).toBeUndefined()
})

const turn = ($: Dollar, over = {}) => $.turn.complete({ answer: '', durationMs: 1, ...over } as never)

test('a turn updates the figures; a subagent’s does not', async ($, on) => {
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  on('turn.complete', () => ({ text: '' }) as never)
  await start($)
  usage.breakdown = breakdown({ totalTokens: 90_000 })
  await turn($, { agentId: 'a1' })
  expect((await drawn($)).total).toBe('context 80k of 200k (40%)')
  await turn($)
  expect((await drawn($)).total).toBe('context 90k of 200k (45%)')
})

test('when the figures cannot be read, the turn goes on and the last ones stay', async ($, on) => {
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  on('turn.complete', () => ({ text: 'done' }) as never)
  await start($)
  usage.isBroken = true
  expect(await turn($)).toMatchObject({ text: 'done' })
  expect(usage.logs).toMatchObject([{ text: expect.stringContaining('could not read the context figures'), to: 'debug' }])
  expect((await drawn($)).total).toBe('context 80k of 200k (40%)')
})

const SUMMARY = [{ role: 'user', text: 'So far', toolUses: [] }]

test('a reading with no breakdown, or no window, keeps the last figures', async ($, on) => {
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  on('turn.complete', () => ({ text: '' }) as never)
  await start($)
  for (const next of [undefined, breakdown({ rawMaxTokens: 0 })]) {
    usage.breakdown = next
    await turn($)
    expect((await drawn($)).total).toBe('context 80k of 200k (40%)')
  }
})

test('a compaction updates the figures once it is in place', async ($, on) => {
  const clock = mock.clock(on)
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  on('session.compact', () => ({ messages: SUMMARY }) as never)
  await start($)

  const compact = async (e = {}) => {
    await $.session.compact({ trigger: 'manual', messages: SUMMARY, ...e } as never)
    const before = (await drawn($)).total
    await clock.advance(1_000)
    return [before, (await drawn($)).total]
  }
  const OLD = 'context 80k of 200k (40%)'
  usage.breakdown = breakdown({ totalTokens: 20_000 })
  expect(await compact({ agentId: 'a1' })).toEqual([OLD, OLD])
  expect(await compact({ trigger: 'precompute' })).toEqual([OLD, OLD])
  expect(await compact()).toEqual([OLD, 'context 20k of 200k (10%)'])
})

test('a swapped conversation is read again shortly after', async ($, on) => {
  const clock = mock.clock(on)
  const usage: Usage = { breakdown: breakdown() }
  engine(on, usage)
  // The kit lets a test refuse a swap, not make one; the mod reads again either way.
  on('session.load', () => ({ skip: 'on hold' }))
  await start($)
  usage.breakdown = breakdown({ totalTokens: 10_000 })
  await $.session.load({ messages: [] })
  expect((await drawn($)).total).toBe('context 80k of 200k (40%)')
  await clock.advance(1_000)
  expect((await drawn($)).total).toBe('context 10k of 200k (5%)')
})

test('after /clear the bar follows the choice in the store', async ($, on) => {
  const clock = mock.clock(on)
  const store: Record<string, unknown> = {}
  engine(on, { breakdown: breakdown() }, store)
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.load', () => ({ skip: 'on hold' }))
  await start($)
  store.isHidden = true
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: {} } as never)
  await $.session.load({ messages: [] })
  await clock.advance(1_000)
  expect((await drawn($)).total).toBeUndefined()
})

test('a rewind keeps a choice that could not be saved', async ($, on) => {
  const clock = mock.clock(on)
  engine(on, { breakdown: breakdown() }, null)
  on('session.load', () => ({ skip: 'on hold' }))
  await start($)
  await $.command.run({ command: 'context-bar', args: '' } as never)
  await $.session.load({ messages: [] })
  await clock.advance(1_000)
  expect((await drawn($)).total).toBeUndefined()
})

test('ending a conversation for another takes its figures away; other ends do not', async ($, on) => {
  engine(on, { breakdown: breakdown() })
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  for (const [reason, isKept] of [['logout', true], ['clear', false], ['resume', false]] as const) {
    await start($)
    await $.session.end({ reason, sessionId: 's1', resume: {} } as never)
    expect((await drawn($)).total !== undefined).toBe(isKept)
  }
})
