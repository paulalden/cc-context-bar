export type Item = { name: string; tokens: number }

export type Section = {
  id: string
  label: string
  about: string
  color: string
  tokens: number
  items: Item[] // the largest, up to a limit
  count: number // how many there are in all
}

export type Context = { sections: Section[]; total: number; window: number }

declare module 'claude-code' {
  interface PluginState {
    'context-bar': { context: Context | null; isHidden: boolean }
  }
}
