import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'context-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const row = (id: string, name: string, tokens: number, kind = 'used') =>
  ({ id, name, tokens, kind, color: 'inactive', isDeferred: kind === 'deferred' })

const breakdown = {
  categories: [
    row('system_prompt', 'System prompt', 4200),
    row('mcp_tools', 'MCP tools', 52000),
    row('mcp_tools_deferred', 'MCP tools (deferred)', 70000, 'deferred'),
    row('skills', 'Skills', 2100),
    row('messages', 'Messages', 1000),
    row('custom_agents', 'Custom agents', 0),
    row('free_space', 'Free space', 897000, 'free'),
  ],
  mcpTools: [
    { name: 'a', serverName: 'Gmail', tokens: 30000, isLoaded: true },
    { name: 'b', serverName: 'Gmail', tokens: 10000, isLoaded: true },
    { name: 'c', serverName: 'Dropbox', tokens: 12000, isLoaded: true },
    { name: 'd', serverName: 'Slack', tokens: 70000, isLoaded: false },
  ],
  skills: { skillFrontmatter: Array.from({ length: 25 }, (_, i) => ({ name: `skill-${i + 1}`, tokens: (i + 1) * 100 })) },
  agents: [],
  messageBreakdown: { userMessageTokens: 1500, toolResultTokens: 500 }, // sums past the row
  totalTokens: 90000,
  rawMaxTokens: 1000000,
  autoCompactThreshold: 967000,
}

const CASES = [
  { surface: 'terminal', canHover: false },
  { surface: 'terminal', canHover: true, viewport: { columns: 100, rows: 40, isFullscreen: true } },
  { surface: 'desktop', canHover: true },
  { surface: 'vscode', canHover: true },
  { surface: 'mobile', canHover: false },
] as const

test('draws the bar, labels and panels on every surface', async ($, on) => {
  mock.store(on)
  on('command.register', () => ({ value: { command: 'context-bar' } }))
  on('session.usage', () => ({ value: { context: { breakdown } } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const { canHover, ...target } of CASES) {
    const ui = await $.ui.mount({ ...BAND, ...target } as never)
    const text = async (t: RegExp) => (await ui.find({ type: 'Text', text: t }))?.text

    expect(await text(/^context/)).toBe('context 90k of 1M')
    // Labels carry sizes only where no panel can open to give them.
    expect(await text(/^system prompt( [\d.]+k)?$/)).toBe(canHover ? 'system prompt' : 'system prompt 4.2k')
    expect(await text(/^mcp tools( [\d.]+k)?$/)).toBe(canHover ? 'mcp tools' : 'mcp tools 52k')
    expect(await text(/^free( [\d.]+k)?$/)).toBe(canHover ? 'free' : undefined)
    expect(await text(/^agents|deferred/)).toBeUndefined()

    // Panels: only where a pointer can open them.
    expect(await text(/under 1%/)).toBe(canHover ? '4.2k · under 1%' : undefined)
    expect(await text(/Gmail/)).toBe(canHover ? 'Gmail (2 tools)' : undefined)
    expect(await text(/Slack/)).toBeUndefined()
    // Two columns of ten fit: the largest 20 of 25.
    expect(await text(/^skill-6$/)).toBe(canHover ? 'skill-6' : undefined)
    expect(await text(/^skill-5$/)).toBeUndefined()
    expect(await text(/and \d+ more/)).toBe(canHover ? 'and 5 more' : undefined)
    // The messages split keeps its proportions within the row's total.
    expect(await text(/^750$/)).toBe(canHover ? '750' : undefined)
    expect(await text(/^250$/)).toBe(canHover ? '250' : undefined)

    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.includes('"hover"')).toBe(canHover)
    expect(drawn.includes('"display":"none"')).toBe(canHover)
    await ui.unmount()
  }
})

test('/context-bar hides the bar, then shows it again', async ($, on) => {
  mock.store(on)
  on('command.register', () => ({ value: { command: 'context-bar' } }))
  on('session.usage', () => ({ value: { context: { breakdown } } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const isDrawn = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
    const found = await ui.find({ type: 'Text', text: /^context/ })
    await ui.unmount()
    return found !== undefined
  }
  const toggle = () => $.command.run({ command: 'context-bar', args: '' } as never)

  expect(await isDrawn()).toBe(true)
  await toggle()
  expect(await isDrawn()).toBe(false)
  // A new session keeps the choice.
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(await isDrawn()).toBe(false)
  await toggle()
  expect(await isDrawn()).toBe(true)
})

test('a terminal puts the labels above the bar at any width', async ($, on) => {
  mock.store(on)
  on('command.register', () => ({ value: { command: 'context-bar' } }))
  on('session.usage', () => ({ value: { context: { breakdown } } as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const bodyColumns of [50, 200]) {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns }, surface: 'terminal' } as never)
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.indexOf('system prompt 4.2k')).toBeGreaterThan(-1)
    expect(drawn.indexOf('━')).toBeGreaterThan(drawn.indexOf('system prompt 4.2k'))
    await ui.unmount()
  }
})
