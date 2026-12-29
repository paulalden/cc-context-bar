import type { ContextCategoryId, SessionContextBreakdown } from 'claude-code'

import type { Context, Item } from '../types'

export const TRACK = '#343743'
const OTHER = '#8a8f98'
const MAX_ITEMS = 40

const INFO: Partial<Record<ContextCategoryId, { label: string; color: string; about: string }>> = {
  system_prompt: { label: 'system prompt', color: '#7b98d1', about: "Claude Code's built-in instructions" },
  system_tools: { label: 'tools', color: '#8fc1c9', about: 'Built-in tools, such as reading files and running commands' },
  mcp_tools: { label: 'mcp tools', color: '#9680f5', about: 'Tools from your connected services' },
  mcp_instructions: { label: 'mcp instructions', color: '#c3b5fa', about: 'How-to notes your connected services supply' },
  custom_agents: { label: 'agents', color: '#a3c585', about: 'Descriptions of the helper agents Claude can use' },
  memory_files: { label: 'memory files', color: '#dfc073', about: 'Your CLAUDE.md and saved memory' },
  skills: { label: 'skills', color: '#dd9dbd', about: 'The list of skills Claude can use' },
  messages: { label: 'messages', color: '#c96f4f', about: 'This conversation, which grows as you talk' },
  free_space: { label: 'free', color: TRACK, about: 'Space left in this session' },
}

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

function itemsOf(id: ContextCategoryId | undefined, b: SessionContextBreakdown): Item[] {
  const m = b.messageBreakdown
  switch (id) {
    case 'mcp_tools':
      return byServer(b.mcpTools)
    case 'custom_agents':
      return b.agents.map(a => ({ name: a.agentType, tokens: a.tokens }))
    case 'memory_files':
      return b.memoryFiles.map(f => ({ name: f.path.split('/').slice(-2).join('/'), tokens: f.tokens }))
    case 'skills':
      return b.skills?.skillFrontmatter ?? []
    case 'messages':
      return m
        ? [
            { name: 'your messages', tokens: m.userMessageTokens },
            { name: "Claude's replies", tokens: m.assistantMessageTokens },
            { name: 'tool calls', tokens: m.toolCallTokens },
            { name: 'tool results', tokens: m.toolResultTokens },
            { name: 'attachments and reminders', tokens: m.attachmentTokens },
            { name: 'session details', tokens: m.redirectedContextTokens },
            { name: 'other', tokens: m.unattributedTokens },
          ]
        : []
    case 'free_space':
      return b.autoCompactThreshold === undefined
        ? []
        : [{ name: 'older chat summarised at', tokens: b.autoCompactThreshold }]
    default:
      return []
  }
}

export function toContext(b: SessionContextBreakdown): Context {
  return {
    total: b.totalTokens,
    window: b.rawMaxTokens,
    sections: b.categories
      .filter(c => (c.kind === 'used' || c.kind === 'free') && c.tokens > 0)
      .map(c => {
        const info = c.id && INFO[c.id]
        const all = itemsOf(c.id, b).filter(i => i.tokens > 0)
        // The messages split is its own estimate and can pass the row's total: keep its proportions.
        const sum = all.reduce((n, i) => n + i.tokens, 0)
        const scale = c.id === 'messages' && sum > c.tokens ? c.tokens / sum : 1
        const items = all
          .map(({ name, tokens }) => ({ name, tokens: Math.round(tokens * scale) }))
          .sort((x, y) => y.tokens - x.tokens)
        return {
          id: c.id ?? c.name,
          label: info?.label ?? c.name.toLowerCase(),
          about: info?.about ?? '',
          color: info?.color ?? OTHER,
          tokens: c.tokens,
          items: items.slice(0, MAX_ITEMS),
          count: items.length,
        }
      }),
  }
}
