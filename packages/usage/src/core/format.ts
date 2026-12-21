/** Small formatting helpers shared by the renderer and adapters. */

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m'
  const units: [number, string][] = [
    [86400, 'd'],
    [3600, 'h'],
    [60, 'm'],
  ]
  for (const [size, suffix] of units) {
    if (seconds >= size) {
      const value = seconds / size
      const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10
      return `${rounded}${suffix}`
    }
  }
  return `${Math.round(seconds)}s`
}

export function formatWindowLength(seconds: number): string {
  // Snap common windows to friendly names.
  const table: Record<number, string> = {
    300: '5m',
    3600: '1h',
    18000: '5h',
    86400: '24h',
    604800: '7d',
    2592000: '30d',
  }
  return table[seconds] ?? formatDuration(seconds)
}

export function formatReset(resetsAt: number | undefined, now: number): string | undefined {
  if (!resetsAt) return undefined
  const deltaSeconds = (resetsAt - now) / 1000
  if (deltaSeconds <= 0) return 'resets now'
  return `resets in ${formatDuration(deltaSeconds)}`
}

export function parseIsoToMillis(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

export function formatMoney(amount: number, currency = 'USD'): string {
  const symbol = currency === 'USD' ? '$' : `${currency} `
  const abs = Math.abs(amount)
  const digits = abs > 0 && abs < 1 ? 3 : 2
  return `${amount < 0 ? '-' : ''}${symbol}${abs.toFixed(digits)}`
}

export function formatPercent(percent: number): string {
  const clamped = Math.max(0, Math.min(100, percent))
  if (clamped > 0 && clamped < 1) return '<1%'
  return `${Math.round(clamped)}%`
}

export function formatCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return `${value}`
}
