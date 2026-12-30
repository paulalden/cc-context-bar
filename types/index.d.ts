export type Item = { name: string; tokens: number }

export type Section = {
  id: string
  // Content in the window, the space left, or the space kept back for a compaction.
  kind: 'used' | 'free' | 'reserve'
  label: string
  about: string
  color: `#${string}` // six digits, so a fade can be added to it
  tokens: number
  items: Item[] // largest first
}

export type Context = {
  sections: Section[] // in the order drawn
  total: number
  window: number
  compactsAt?: number // absent when auto-compaction is off
}

declare module 'claude-code' {
  interface PluginState {
    // `isHidden` is null until the stored choice has been read.
    'context-bar': { context: Context | null; isHidden: boolean | null }
  }
}
