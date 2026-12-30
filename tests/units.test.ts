import { expect, test } from 'claude-code/testing'

import { fmt, lengths, paged, percent, wrappedRows } from '../hooks/layout'
import { toContext } from '../hooks/sections'
import { breakdown, row } from './fixture'

test('fmt: short at every size', () => {
  expect([0, 999, 1_000, 9_949, 9_950, 999_499, 999_500, 1_250_000].map(fmt)).toEqual(
    ['0', '999', '1.0k', '9.9k', '10k', '999k', '1M', '1.3M'],
  )
})

test('percent: whole, but never a false zero', () => {
  expect([0, 1, 999, 1_000, 40_000, 100_000, 120_000].map(n => percent(n, 100_000))).toEqual(
    ['0%', 'under 1%', 'under 1%', '1%', '40%', '100%', '120%'],
  )
})

test('lengths: in proportion, each at least one, never longer than the bar', () => {
  expect(lengths([50, 25], 100, 20)).toEqual([10, 5])
  expect(lengths([1, 50], 1_000_000, 20)).toEqual([1, 1])
  expect(lengths([99, 1, 1], 100, 10)).toEqual([8, 1, 1])
  expect(lengths([300, 100], 100, 10)).toEqual([5, 5])
  expect(lengths([1, 1, 1], 100, 2)).toEqual([1, 1, 1])
  expect(lengths([], 100, 10)).toEqual([])
})

test('paged: columns of rows, and how many are left over', () => {
  expect(paged([1, 2, 3, 4, 5], 2, 2)).toEqual({ columns: [[1, 2], [3, 4]], more: 1 })
  expect(paged([1, 2, 3], 2, 2)).toEqual({ columns: [[1, 2], [3]], more: 0 })
  expect(paged([], 2, 2)).toEqual({ columns: [], more: 0 })
  expect(paged([1, 2], 0, 2)).toEqual({ columns: [], more: 2 })
})

const section = (id: string, over = {}) => toContext(breakdown(over))?.sections.find(s => s.id === id)

test('toContext: used rows as they come, then free, then the reserve; no empty or deferred rows', () => {
  const c = toContext(breakdown())
  expect(c).toMatchObject({ total: 80_000, window: 200_000, compactsAt: 180_000 })
  expect(c?.sections.map(s => [s.id, s.kind])).toEqual([
    ['system_prompt', 'used'],
    ['mcp_tools', 'used'],
    ['custom_agents', 'used'],
    ['memory_files', 'used'],
    ['skills', 'used'],
    ['messages', 'used'],
    ['free_space', 'free'],
    ['autocompact_buffer', 'reserve'],
  ])
})

test('toContext: what each section holds, largest first', () => {
  expect(section('mcp_tools')?.items).toEqual([
    { name: 'Gmail (2 tools)', tokens: 28_000 },
    { name: 'Dropbox (1 tool)', tokens: 12_000 },
  ])
  expect(section('custom_agents')?.items).toEqual([{ name: 'reviewer', tokens: 500 }])
  expect(section('memory_files')?.items).toEqual([{ name: 'project/CLAUDE.md', tokens: 6_500 }])
  expect(section('skills')?.items).toHaveLength(45)
  expect(section('skills')?.items[0]).toEqual({ name: 'skill-45', tokens: 45 })
  expect(section('system_prompt')?.items).toEqual([])
  const tools = { categories: [row('system_tools', 'System tools', 900)], systemTools: [{ name: 'Bash', tokens: 900 }] }
  expect(section('system_tools', tools)?.items).toEqual([{ name: 'Bash', tokens: 900 }])
})

test('toContext: a Windows memory path is shortened too', () => {
  const memoryFiles = [{ path: 'C:\\work\\app\\CLAUDE.md', type: 'Project', tokens: 5 }]
  expect(section('memory_files', { memoryFiles })?.items[0]?.name).toBe('app/CLAUDE.md')
})

test('toContext: a messages split past its row is scaled to it, and one within it is left', () => {
  expect(section('messages')?.items).toEqual([
    { name: 'tool results', tokens: 15_000 },
    { name: "Claude's replies", tokens: 7_000 },
    { name: 'tool calls', tokens: 5_000 },
    { name: 'your messages', tokens: 3_000 },
  ])
  const categories = [row('messages', 'Messages', 90_000)]
  expect(section('messages', { categories })?.items[0]).toEqual({ name: 'tool results', tokens: 30_000 })
})

test('toContext: the free section says when chat is summarised, unless that is off', () => {
  expect(section('free_space')?.about).toBe('Space left. Older chat is summarised at 180k')
  const off = { autoCompactThreshold: undefined }
  expect(section('free_space', off)?.about).toBe('Space left')
  expect(toContext(breakdown(off))).not.toHaveProperty('compactsAt')
})

test('toContext: optional parts may be absent, and a row may be one it does not know', () => {
  expect(section('skills', { skills: undefined })?.items).toEqual([])
  expect(section('messages', { messageBreakdown: undefined })?.items).toEqual([])
  const { id: _, ...unnamed } = row('skills', 'Brand New', 10)
  expect(toContext(breakdown({ categories: [unnamed] }))?.sections).toMatchObject([
    { id: 'Brand New', label: 'brand new', about: '', tokens: 10, items: [] },
  ])
})

test('toContext: rows without an id still say what they are', () => {
  const categories = breakdown().categories.map(({ id: _, ...unnamed }) => unnamed)
  const free = toContext(breakdown({ categories }))?.sections.find(s => s.kind === 'free')
  expect(free).toMatchObject({ label: 'free space', about: 'Space left. Older chat is summarised at 180k' })
})

test('toContext: the other reserve, connected services’ notes, and tools with no list of them', () => {
  const categories = [
    row('compact_buffer', 'Compact buffer', 10, 'buffer'),
    row('mcp_instructions', 'MCP instructions', 20),
    row('system_tools', 'System tools', 30),
  ]
  expect(toContext(breakdown({ categories }))?.sections).toMatchObject([
    { label: 'mcp instructions', color: '#c3b5fa', items: [] },
    { label: 'tools', items: [] },
    { label: 'reserved', kind: 'reserve' },
  ])
})

test('toContext: no window, no bar', () => {
  expect(toContext(breakdown({ rawMaxTokens: 0 }))).toBeNull()
})

test('wrappedRows: a box goes whole onto the next row', () => {
  expect(wrappedRows([], 10)).toBe(0)
  expect(wrappedRows([5, 5], 10)).toBe(1)
  expect(wrappedRows([6, 6, 6], 10)).toBe(3) // 18 cells, but no two share a row
  expect(wrappedRows([20, 5], 10)).toBe(2)
})
