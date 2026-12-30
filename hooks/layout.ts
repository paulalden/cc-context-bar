// Token counts as text, and tokens as lengths of bar. Nothing here draws.

export const fmt = (n: number): string => {
  if (n >= 999_500) return `${+(n / 1e6).toFixed(1)}M`
  if (n >= 9_950) return `${Math.round(n / 1e3)}k`
  if (n >= 1_000) return `${(n / 1e3).toFixed(1)}k`
  return `${n}`
}

export const percent = (tokens: number, window: number): string => {
  const share = (tokens / window) * 100
  return share > 0 && share < 1 ? 'under 1%' : `${Math.round(share)}%`
}

// Each count's share of a bar `units` long. Every count gets at least one unit so it
// can be seen, and the longest give units up when that makes the bar too long.
export const lengths = (counts: number[], window: number, units: number): number[] => {
  const out = counts.map(n => Math.min(units, Math.max(1, Math.round((n / window) * units))))
  let extra = out.reduce((sum, n) => sum + n, 0) - units
  while (extra > 0) {
    const longest = Math.max(...out)
    if (longest <= 1) break
    out[out.indexOf(longest)] = longest - 1
    extra--
  }
  return out
}

// A list as columns of `rows`, with how many did not fit.
export const paged = <T>(list: T[], rows: number, columns: number): { columns: T[][]; more: number } => {
  const shown = list.slice(0, rows * columns) // none when there is no row to spare
  return {
    columns: Array.from({ length: shown.length && Math.ceil(shown.length / rows) }, (_, i) => shown.slice(i * rows, (i + 1) * rows)),
    more: list.length - shown.length,
  }
}

// The rows boxes of these widths take when each goes whole onto the next row if it won't fit.
export function wrappedRows(widths: number[], columns: number): number {
  let rows = 0
  let left = 0
  for (const width of widths) {
    if (rows === 0 || width > left) {
      rows += 1
      left = columns
    }
    left -= width
  }
  return rows
}
