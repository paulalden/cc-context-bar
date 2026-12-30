// The engine's breakdown, shaped into what the bar draws.
import type { ContextCategory, ContextCategoryId, SessionContextBreakdown } from 'claude-code'

import type { Context, Item, Section } from '../types'
import { fmt } from './layout'

const SPACE_LEFT = 'Space left'

type Info = Pick<Section, 'label' | 'color' | 'about'>

const GREY = '#7d8494' // reads on light and dark

const RESERVE: Info = { label: 'reserved', color: GREY, about: 'Kept back so older chat can be summarised' }

const INFO: Partial<Record<ContextCategoryId, Info>> = {
  system_prompt: { label: 'system prompt', color: '#7b98d1', about: "Claude Code's built-in instructions" },
  system_tools: { label: 'tools', color: '#8fc1c9', about: 'Built-in tools, such as reading files and running commands' },
  mcp_tools: { label: 'mcp tools', color: '#9680f5', about: 'Tools from your connected services' },
  mcp_instructions: { label: 'mcp instructions', color: '#c3b5fa', about: 'How-to notes your connected services supply' },
  custom_agents: { label: 'agents', color: '#a3c585', about: 'Descriptions of the helper agents Claude can use' },
  memory_files: { label: 'memory files', color: '#dfc073', about: 'Your CLAUDE.md and saved memory' },
  skills: { label: 'skills', color: '#dd9dbd', about: 'The list of skills Claude can use' },
  messages: { label: 'messages', color: '#c96f4f', about: 'This conversation, which grows as you talk' },
  free_space: { label: 'free', color: GREY, about: SPACE_LEFT },
  autocompact_buffer: RESERVE,
  compact_buffer: RESERVE,
}

// `deferred` rows are left out: their tools load on demand and take no room until then.
const KINDS: Partial<Record<ContextCategory['kind'], Section['kind']>> = {
  used: 'used',
  free: 'free',
  buffer: 'reserve',
}
const ORDER: Section['kind'][] = ['used', 'free', 'reserve']

function byServer(tools: SessionContextBreakdown['mcpTools']): Item[] {
  const servers = new Map<string, { tokens: number; count: number }>()
  for (const t of tools.filter(t => t.isLoaded)) {
    const s = servers.get(t.serverName) ?? { tokens: 0, count: 0 }
    servers.set(t.serverName, { tokens: s.tokens + t.tokens, count: s.count + 1 })
  }
  return [...servers].map(([name, s]) => ({
    name: `${name} (${s.count} ${s.count === 1 ? 'tool' : 'tools'})`,
    tokens: s.tokens,
  }))
}

// The messages split is its own estimate and can pass the row's total: keep its proportions.
function messageItems(m: NonNullable<SessionContextBreakdown['messageBreakdown']>, total: number): Item[] {
  const items = [
    { name: 'your messages', tokens: m.userMessageTokens },
    { name: "Claude's replies", tokens: m.assistantMessageTokens },
    { name: 'tool calls', tokens: m.toolCallTokens },
    { name: 'tool results', tokens: m.toolResultTokens },
    { name: 'attachments and reminders', tokens: m.attachmentTokens },
    { name: 'session details', tokens: m.redirectedContextTokens },
    { name: 'other', tokens: m.unattributedTokens },
  ]
  const sum = items.reduce((n, i) => n + i.tokens, 0)
  const scale = sum > total ? total / sum : 1
  return items.map(i => ({ ...i, tokens: Math.round(i.tokens * scale) }))
}

function itemsOf(row: ContextCategory, b: SessionContextBreakdown): Item[] {
  switch (row.id) {
    case 'system_tools':
      return b.systemTools ?? []
    case 'mcp_tools':
      return byServer(b.mcpTools)
    case 'custom_agents':
      return b.agents.map(a => ({ name: a.agentType, tokens: a.tokens }))
    case 'memory_files':
      return b.memoryFiles.map(f => ({ name: f.path.split(/[\\/]/).slice(-2).join('/'), tokens: f.tokens }))
    case 'skills':
      return b.skills?.skillFrontmatter ?? []
    case 'messages':
      return b.messageBreakdown ? messageItems(b.messageBreakdown, row.tokens) : []
    default:
      return []
  }
}

// Null when there is no window to measure against, so nothing is drawn.
export function toContext(b: SessionContextBreakdown): Context | null {
  if (!(b.rawMaxTokens > 0)) return null

  const compactsAt = b.autoCompactThreshold
  const sections = b.categories.flatMap((row): Section[] => {
    const kind = KINDS[row.kind]
    if (!kind || row.tokens <= 0) return []
    // An engine newer than this mod can name rows it does not know.
    const info: Info = (row.id && INFO[row.id]) ?? { label: row.name.toLowerCase(), color: GREY, about: '' }
    return [
      {
        id: row.id ?? row.name,
        kind,
        ...info,
        about: kind === 'free' && compactsAt ? `${SPACE_LEFT}. Older chat is summarised at ${fmt(compactsAt)}` : info.about,
        tokens: row.tokens,
        items: itemsOf(row, b)
          .filter(i => i.tokens > 0)
          .map(({ name, tokens }) => ({ name, tokens }))
          .sort((x, y) => y.tokens - x.tokens),
      },
    ]
  })

  return {
    total: b.totalTokens,
    window: b.rawMaxTokens,
    ...(compactsAt ? { compactsAt } : {}),
    sections: sections.sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind)),
  }
}
