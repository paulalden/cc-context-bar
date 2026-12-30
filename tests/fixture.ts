import type { ContextCategory, ContextCategoryId, SessionContextBreakdown } from 'claude-code'

export const row = (
  id: ContextCategoryId,
  name: string,
  tokens: number,
  kind: ContextCategory['kind'] = 'used',
): ContextCategory => ({ id, name, tokens, kind, color: 'inactive', isDeferred: kind === 'deferred' })

// A window of 200k with 80k used, a compaction reserve, and every kind of row.
export const breakdown = (over: Partial<SessionContextBreakdown> = {}): SessionContextBreakdown => ({
  categories: [
    row('system_prompt', 'System prompt', 1_000),
    row('mcp_tools', 'MCP tools', 40_000),
    row('mcp_tools_deferred', 'MCP tools (deferred)', 70_000, 'deferred'),
    row('custom_agents', 'Custom agents', 500),
    row('memory_files', 'Memory files', 6_500),
    row('skills', 'Skills', 2_000),
    row('messages', 'Messages', 30_000),
    row('system_tools', 'System tools', 0),
    row('autocompact_buffer', 'Autocompact buffer', 20_000, 'buffer'),
    row('free_space', 'Free space', 100_000, 'free'),
  ],
  mcpTools: [
    { name: 'a', serverName: 'Gmail', tokens: 20_000, isLoaded: true },
    { name: 'b', serverName: 'Gmail', tokens: 8_000, isLoaded: true },
    { name: 'c', serverName: 'Dropbox', tokens: 12_000, isLoaded: true },
    { name: 'd', serverName: 'Slack', tokens: 70_000, isLoaded: false },
  ],
  memoryFiles: [{ path: '/home/me/project/CLAUDE.md', type: 'Project', tokens: 6_500 }],
  agents: [{ agentType: 'reviewer', source: 'userSettings', tokens: 500 }],
  skills: {
    totalSkills: 45,
    includedSkills: 45,
    tokens: 2_000,
    skillFrontmatter: Array.from({ length: 45 }, (_, i) => ({
      name: `skill-${i + 1}`,
      source: 'userSettings',
      tokens: i + 1,
    })),
  },
  // Twice the messages row: the engine estimates the two apart.
  messageBreakdown: {
    userMessageTokens: 6_000,
    assistantMessageTokens: 14_000,
    toolCallTokens: 10_000,
    toolResultTokens: 30_000,
    attachmentTokens: 0,
    redirectedContextTokens: 0,
    unattributedTokens: 0,
    toolCallsByType: [],
    attachmentsByType: [],
  },
  totalTokens: 80_000,
  maxTokens: 200_000,
  rawMaxTokens: 200_000,
  autocompactSource: 'auto',
  percentage: 40,
  gridRows: [],
  model: 'claude',
  autoCompactThreshold: 180_000,
  isAutoCompactEnabled: true,
  apiUsage: null,
  ...over,
})
