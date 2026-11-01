import { run } from './files.mjs'

// Lefthook 2.2.2 otherwise hides partial changes before our guard sees them.
// This supported flag disables both hiding and upstream auto-staging.
run('pnpm', ['exec', 'lefthook', ...process.argv.slice(2), '--no-stage-fixed', '--no-auto-install'])
