import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Item } from '../types'
import { toContext, TRACK } from './sections'

const FREE_LIT = '#7d8494'
const FREE_LINE = '#565b69' // the empty bar drawn as a thin line
const MAX_ROWS = 10 // of items in a panel
const COLUMN = 40 // the width of a column of items

const context = atom({ plugin: 'context-bar', key: 'context' } as const, null)
const isHidden = atom({ plugin: 'context-bar', key: 'isHidden' } as const, false)

const fmt = (n: number) => {
  if (n >= 999_500) return `${+(n / 1e6).toFixed(1)}M`
  if (n >= 9_950) return `${Math.round(n / 1e3)}k`
  if (n >= 1_000) return `${(n / 1e3).toFixed(1)}k`
  return `${n}`
}

// A colour faded most of the way into the empty bar.
const faded = (hex: string) => {
  const part = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16)
  return `#${[1, 3, 5]
    .map(i => Math.round(part(hex, i) * 0.25 + part(TRACK, i) * 0.75).toString(16).padStart(2, '0'))
    .join('')}`
}

async function refresh($: EngineInterface) {
  const hidden = (await $.store.get('isHidden')) === true // the choice kept across sessions
  await update($, isHidden, () => hidden)
  const { context: c } = await $.session.usage({ breakdown: 'summary' })
  const b = c.breakdown
  if (b) await update($, context, () => toContext(b))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'context-bar', description: 'Hide or show the context bar' })
    await refresh($)
    return result
  })

  on('command.run', { command: 'context-bar' }, async $ => {
    const hidden = !(await read($, isHidden))
    await $.store.set('isHidden', hidden)
    await refresh($)
    return { text: hidden ? 'Context bar hidden. /context-bar shows it again.' : 'Context bar shown.' }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) await refresh($)
    return result
  })

  on('session.compact', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) await refresh($).catch(() => {}) // never let the bar fail a compaction
    return result
  })

  // After /clear the old figures are wrong; the bar returns with the next turn.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await update($, context, () => null)
    return next(e)
  })

  // The pointer anywhere over the keyed Box opens the labels and fades every colour;
  // each section's own hover group lights its colour again and opens its panel.
  // The bar is drawn last, so what opens above it never moves it off the pointer.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const c = await read($, context)
    if (e.props.hasSurvey || c === null || (await read($, isHidden))) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const share = (n: number) => Math.max(1, Math.round((n / c.window) * 100))
    const percent = (n: number) => (n / c.window < 0.01 ? 'under 1%' : `${share(n)}%`)
    const isTerminal = e.surface === 'terminal'
    // Rows a panel can give its items: what its heading, the labels and the bar leave.
    const rows = Math.max(3, Math.min(MAX_ROWS, e.props.maxRows - 7))
    const maxColumns = Math.max(1, Math.floor(e.props.bodyColumns / COLUMN))
    const columnsOf = (items: Item[]) => {
      const shown = items.slice(0, rows * maxColumns)
      return Array.from({ length: Math.ceil(shown.length / rows) }, (_, i) => shown.slice(i * rows, (i + 1) * rows))
    }
    // The terminal reads the mouse in its fullscreen layout only; phones have none.
    const canHover = isTerminal ? e.viewport?.isFullscreen === true : e.surface !== 'mobile'

    const lit = (color: string) => (color === TRACK ? FREE_LIT : color)
    const fades = (color: string) => (canHover ? { hover: { backgroundColor: faded(color) } } : {})
    const lights = (id: string, color: string) =>
      canHover ? { hover: { scope: id, backgroundColor: lit(color) } } : {}

    // The text twice, one over the other: the lower fades with the rest, the upper shows when its section is lit.
    const mark = (id: string, text: string, color: string, bright: string) => (
      <Box width={text.length} flexShrink={0} {...(canHover ? { hover: { scope: id } } : {})}>
        <Text size="caption" color={color} {...(canHover ? { hover: { color: faded(color) } } : {})}>{text}</Text>
        {canHover && (
          <Box position="absolute" top={0} left={0} display="none" hover={{ scope: id, display: 'flex' }}>
            <Text size="caption" color={bright}>{text}</Text>
          </Box>
        )}
      </Box>
    )

    const total = `context ${fmt(c.total)} of ${fmt(c.window)}`
    // The terminal's bar is a thin line of characters: a filled row there is a heavy slab.
    const line = (width: number) => {
      const used = c.sections.filter(s => s.color !== TRACK)
      const cells = used.map(s => Math.max(1, Math.round((s.tokens / c.window) * width)))
      const left = Math.max(0, width - cells.reduce((a, n) => a + n, 0))
      return c.sections.map(s => {
        const at = used.indexOf(s)
        return at < 0
          ? mark(s.id, '─'.repeat(left), FREE_LINE, FREE_LIT)
          : mark(s.id, '━'.repeat(cells[at] ?? 1), s.color, s.color)
      })
    }

    return (
      <Box key="context" flexDirection="column" width="100%">
        {canHover &&
          c.sections.map(s => (
            <Box flexDirection="column" marginBottom="md" display="none" hover={{ scope: s.id, display: 'flex' }}>
              <Box justifyContent="space-between" columnGap={2}>
                <Text size="footnote" wrap="truncate-end">
                  <Text weight="semibold">{s.label}</Text>
                  <Text dimColor>{`  ${s.about}`}</Text>
                </Text>
                <Box flexShrink={0}>
                  <Text size="footnote">{`${fmt(s.tokens)} · ${percent(s.tokens)}`}</Text>
                </Box>
              </Box>
              {s.items.length > 0 && (
                <Box marginTop="xs">
                  {columnsOf(s.items).map(column => (
                    <Box flexDirection="column" width={COLUMN} paddingRight={3}>
                      {column.map(item => (
                        <Box justifyContent="space-between" columnGap={2}>
                          <Text size="caption" dimColor wrap="truncate-end">{item.name}</Text>
                          <Box flexShrink={0}>
                            <Text size="caption">{fmt(item.tokens)}</Text>
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  ))}
                </Box>
              )}
              {s.count > rows * maxColumns && (
                <Text size="caption" dimColor>{`and ${s.count - Math.min(s.items.length, rows * maxColumns)} more`}</Text>
              )}
            </Box>
          ))}
        <Box marginBottom="xs" {...(canHover ? { display: 'none' as const, hover: { display: 'flex' as const } } : {})}>
          <Box flexWrap="wrap">
            {c.sections.filter(s => canHover || s.color !== TRACK).map(s => (
              <Box alignItems="center" columnGap={1} paddingRight={2} {...(canHover ? { hover: { scope: s.id } } : {})}>
                {mark(s.id, '●', lit(s.color), lit(s.color))}
                <Text size="caption" dimColor {...(canHover ? { hover: { scope: s.id, dimColor: false } } : {})}>
                  {/* Where a panel can open, it gives the size; elsewhere the total says what is free. */}
                  {canHover ? s.label : `${s.label} ${fmt(s.tokens)}`}
                </Text>
              </Box>
            ))}
          </Box>
        </Box>
        <Box alignItems="center" columnGap={1}>
          <Box flexGrow={1} height={isTerminal ? 1 : 0.8} overflow="hidden">
            {isTerminal
              ? line(Math.max(10, e.props.bodyColumns - total.length - 1))
              : c.sections.map(s => (
                  <Box
                    {...(s.color === TRACK ? { flexGrow: 1 } : { width: `${share(s.tokens)}%` })}
                    height="100%"
                    backgroundColor={s.color}
                    {...fades(s.color)}
                  >
                    <Box width="100%" height="100%" {...lights(s.id, s.color)} />
                  </Box>
                ))}
          </Box>
          <Text size="caption" dimColor>{total}</Text>
        </Box>
      </Box>
    )
  })
}
