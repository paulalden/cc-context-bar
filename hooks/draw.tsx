// The bar, its labels and its panels, each drawn by its own function.
import type { Elements, RenderElement, RenderSurface } from 'claude-code'

import type { Context, Section } from '../types'
import { fmt, lengths, paged, percent, wrappedRows } from './layout'

export type View = {
  ui: Elements[RenderSurface]
  context: Context
  isTerminal: boolean
  canHover: boolean // whether a pointer can light a section and open its panel
  columns: number
  rows: number // what the drawing should keep to: a panel gives up its items for it
}

const EMPTY = '#8a8f9840' // the empty bar: see-through, so it suits a light or dark app
const EMPTY_LINE = '#565b69' // the same in a terminal, which has no see-through colours
const FADE = '40' // the alpha a section's colour fades to in an app

const NEAR = 0.8 // of the way to a compaction, when the total becomes a warning
const MIN_LINE = 10 // the shortest bar worth drawing in a terminal
const TOTAL_GAP = 1 // between the bar and the total
const LABEL_GAP = 1 // between a label's sign and its name
const LABEL_END = 2 // after a label
const ITEM_COLUMN = 40
const MAX_ITEM_ROWS = 10
const PANEL_ROWS = 5 // a panel's heading and note, the bar, and the gaps between

const isUsed = (s: Section) => s.kind === 'used'

// Hover props, only where a pointer can use them.
const hovers = <T,>({ canHover }: View, hover: T): { hover?: T } => (canHover ? { hover } : {})

// What stands for a section in the labels, as its part of the bar looks.
function signOf({ isTerminal }: View, s: Section): { sign: string; color: string } {
  if (isUsed(s)) return { sign: '●', color: s.color }
  if (isTerminal) return { sign: s.kind === 'free' ? '─' : '┄', color: EMPTY_LINE }
  return { sign: s.kind === 'free' ? '○' : '●', color: s.color }
}

const labelOf = ({ canHover }: View, s: Section) => (canHover ? s.label : `${s.label} ${fmt(s.tokens)}`)

// The rows a panel can give its items: what its own lines, the labels and the bar leave.
function itemRows(view: View): number {
  const widths = view.context.sections.map(s => 1 + LABEL_GAP + labelOf(view, s).length + LABEL_END)
  const left = view.rows - PANEL_ROWS - wrappedRows(widths, view.columns)
  return Math.max(0, Math.min(MAX_ITEM_ROWS, left))
}

// Text that fades while the pointer is on the bar, with a bright copy over it that
// shows while its own section is lit. A hover answers to one scope alone, so one
// Text cannot do both.
function mark({ ui: { Box, Text }, canHover }: View, id: string, text: string, color: string): RenderElement {
  if (!canHover) return <Text size="caption" color={color}>{text}</Text>
  return (
    <Box width={text.length} flexShrink={0} hover={{ scope: id }}>
      <Text size="caption" color={color} hover={{ dimColor: true }}>{text}</Text>
      <Box position="absolute" top={0} left={0} display="none" hover={{ scope: id, display: 'flex' }}>
        <Text size="caption" color={color}>{text}</Text>
      </Box>
    </Box>
  )
}

// What a section holds, open while the pointer is on it.
function panel(view: View, s: Section): RenderElement {
  const { ui: { Box, Text }, context, columns } = view
  const items = paged(s.items, itemRows(view), Math.max(1, Math.floor(columns / ITEM_COLUMN)))
  return (
    <Box flexDirection="column" marginBottom="md" display="none" hover={{ scope: s.id, display: 'flex' }}>
      <Box justifyContent="space-between" columnGap={2}>
        <Text size="footnote" wrap="truncate-end">
          <Text weight="semibold">{s.label}</Text>
          <Text dimColor>{`  ${s.about}`}</Text>
        </Text>
        <Box flexShrink={0}>
          <Text size="footnote">{`${fmt(s.tokens)} · ${percent(s.tokens, context.window)}`}</Text>
        </Box>
      </Box>
      {items.columns.length > 0 && (
        <Box marginTop="xs">
          {items.columns.map(column => (
            <Box flexDirection="column" width={ITEM_COLUMN} paddingRight={3}>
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
      {items.more > 0 && <Text size="caption" dimColor>{`and ${items.more} more`}</Text>}
    </Box>
  )
}

// A dot and a name for each section. With a pointer they open with the bar, and the
// panel gives the size; without one they always show, each with its size.
function labels(view: View): RenderElement {
  const { ui: { Box, Text }, context, canHover } = view
  const shown = canHover ? context.sections : context.sections.filter(isUsed)
  const list = shown.map(s => {
    const { sign, color } = signOf(view, s)
    return (
      <Box alignItems="center" columnGap={LABEL_GAP} paddingRight={LABEL_END} {...hovers(view, { scope: s.id })}>
        {mark(view, s.id, sign, color)}
        <Text size="caption" dimColor {...hovers(view, { scope: s.id, dimColor: false })}>{labelOf(view, s)}</Text>
      </Box>
    )
  })
  if (!canHover) return <Box marginBottom="xs" flexWrap="wrap">{list}</Box>
  return <Box marginBottom="xs" flexWrap="wrap" display="none" hover={{ display: 'flex' }}>{list}</Box>
}

// How much is used: the fullest wording that leaves room for a bar beside it. Near a
// compaction it is a warning, and says when that comes.
function totalOf({ context: { total, window, compactsAt }, columns }: View): { text: string; isNear: boolean } {
  const isNear = total >= (compactsAt ?? window) * NEAR
  const size = `${fmt(total)} of ${fmt(window)}`
  const text = `context ${size} (${percent(total, window)})`
  const wordings = [...(isNear && compactsAt ? [`${text}, summarised at ${fmt(compactsAt)}`] : []), text]
  return { text: wordings.find(w => w.length + TOTAL_GAP + MIN_LINE <= columns) ?? size, isNear }
}

// Every section but the free one with its length; the free one takes what is left.
function measured({ context }: View, units: number): { section: Section; length: number }[] {
  const isFree = (s: Section) => s.kind === 'free'
  const filled = context.sections.filter(s => !isFree(s))
  const sizes = lengths(filled.map(s => s.tokens), context.window, units)
  const left = Math.max(0, units - sizes.reduce((sum, n) => sum + n, 0))
  return context.sections.map(section => ({
    section,
    length: isFree(section) ? left : sizes[filled.indexOf(section)]!,
  }))
}

// The terminal's bar is a thin line of characters: a filled row there is a heavy slab.
function terminalBar(view: View, width: number): RenderElement[] {
  if (width < MIN_LINE) return []
  return measured(view, width).map(({ section: s, length }) => {
    const { sign, color } = signOf(view, s)
    return mark(view, s.id, (isUsed(s) ? '━' : sign).repeat(length), color)
  })
}

// Off the terminal, filled boxes; each holds another that lights it, for the same
// reason `mark` draws its text twice.
function appBar(view: View): RenderElement[] {
  const { ui: { Box }, canHover } = view
  return measured(view, 100).map(({ section: s, length }) => {
    const isFree = s.kind === 'free'
    return (
      <Box
        {...(isFree ? { flexGrow: 1 } : { width: `${length}%` as const })}
        height="100%"
        backgroundColor={isFree ? EMPTY : s.color}
        {...hovers(view, { backgroundColor: isFree ? EMPTY : `${s.color}${FADE}` })}
      >
        {canHover && <Box width="100%" height="100%" hover={{ scope: s.id, backgroundColor: s.color }} />}
      </Box>
    )
  })
}

// The pointer anywhere over the keyed Box opens the labels and fades every colour; each
// section's own scope lights its colour again and opens its panel. The bar is drawn
// last, so what opens above never moves it off the pointer.
export function drawBar(view: View): RenderElement {
  const { ui: { Box, Text }, context, isTerminal, canHover, columns } = view
  const { text, isNear } = totalOf(view)
  return (
    <Box key="context" flexDirection="column" width="100%">
      {canHover && context.sections.map(s => panel(view, s))}
      {labels(view)}
      <Box alignItems="center" columnGap={TOTAL_GAP}>
        <Box flexGrow={1} height={isTerminal ? 1 : 0.8} overflow="hidden">
          {isTerminal ? terminalBar(view, columns - text.length - TOTAL_GAP) : appBar(view)}
        </Box>
        <Text size="caption" {...(isNear ? { color: 'warning' } : { dimColor: true })}>{text}</Text>
      </Box>
    </Box>
  )
}
