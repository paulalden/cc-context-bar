// When the bar's figures are read, the /context-bar command, and where the bar goes.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { drawBar } from './draw'
import { toContext } from './sections'

const context = atom({ plugin: 'context-bar', key: 'context' } as const, null)
const isHidden = atom({ plugin: 'context-bar', key: 'isHidden' } as const, null)

const HIDDEN = 'isHidden' // the choice's key in the store, which outlives the session

// The bar is an extra: when the figures can't be read it keeps the last ones, and
// whatever event asked goes on as if the bar were not there.
async function refresh($: EngineInterface): Promise<void> {
  try {
    const { context: usage } = await $.session.usage({ breakdown: 'summary' })
    const next = usage.breakdown && toContext(usage.breakdown)
    if (next) await update($, context, () => next)
  } catch (error) {
    $.ui.log(`could not read the context figures: ${error}`, { to: 'debug' })
  }
}

// A new conversation holds no choice, so it comes from the store. One already made here
// stands: the store may have refused it. One that can't be read stays unread, so the
// next conversation asks again.
async function recall($: EngineInterface): Promise<void> {
  if ((await read($, isHidden)) !== null) return
  try {
    const hidden = (await $.store.get(HIDDEN)) === true
    await update($, isHidden, () => hidden)
  } catch (error) {
    $.ui.log(`could not read whether the bar is hidden: ${error}`, { to: 'debug' })
  }
}

// A compaction or another conversation is only in place once every hook has answered,
// so a hook that waits for the new figures would read the old ones. Half a second is
// ample for that and too short to notice; the next turn reads them again regardless.
const soon = ($: EngineInterface, run: () => Promise<void>) => $.clock.after(500, () => void run())

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await recall($)
    await refresh($)
    await $.command.register({ name: 'context-bar', description: 'Hide or show the context bar' })
    return result
  })

  on('command.run', { command: 'context-bar' }, async $ => {
    const hidden = !(await read($, isHidden))
    await update($, isHidden, () => hidden)
    const isKept = await $.store.set(HIDDEN, hidden).then(() => true, () => false)
    const text = hidden ? 'Context bar hidden. /context-bar shows it again.' : 'Context bar shown.'
    return { text: isKept ? text : `${text} This could not be saved, so it lasts for this session only.` }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId) await refresh($)
    return result
  })

  // A precompute puts nothing in place, so the figures have not moved.
  on('session.compact', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId && e.trigger !== 'precompute') soon($, () => refresh($))
    return result
  })

  // After /clear or /resume the old figures and choice are another conversation's.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' || e.reason === 'resume') {
      await update($, context, () => null)
      await update($, isHidden, () => null)
    }
    return next(e)
  })

  // /clear, /resume, /branch and /rewind all swap the conversation.
  on('session.load', async ($, e, next) => {
    const result = await next(e)
    soon($, () => recall($).then(() => refresh($)))
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const shown = await read($, context)
    if (e.props.hasSurvey || shown === null || (await read($, isHidden))) return next(e)

    const isTerminal = e.surface === 'terminal'
    return drawBar({
      ui: $.ui.resolve(e),
      context: shown,
      isTerminal,
      // The terminal reads the mouse in its fullscreen layout only; phones have none.
      canHover: isTerminal ? e.viewport?.isFullscreen === true : e.surface !== 'mobile',
      columns: e.props.bodyColumns,
      rows: e.props.maxRows,
    })
  })
}
