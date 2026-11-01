import { git, run } from './files.mjs'

// Do not shadow an inherited/global hooksPath or overwrite a local custom one.
let hooksPath = ''
try {
  hooksPath = git(['config', '--get', 'core.hooksPath']).trim()
} catch (error) {
  if (error.status !== 1) throw error
}
if (hooksPath) {
  throw new Error(
    `core.hooksPath is already configured (${hooksPath}). Resolve it explicitly before installing repository hooks; no configuration was changed.`,
  )
}
run('pnpm', ['exec', 'lefthook', 'install'])
