import { readFileSync } from 'node:fs'

// Capture the loaded adapter version, not the checkout at the time of each turn.
export const trackerVersion: string = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version
