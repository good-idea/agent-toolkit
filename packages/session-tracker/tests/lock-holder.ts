import { createSessionStore } from '../store.js'

const store = createSessionStore(process.argv[2], 's')
await store.update(async snapshot => {
  process.stdout.write('locked\n')
  await new Promise<void>(resolve => process.stdin.once('data', () => resolve()))
  return {
    snapshot: { ...snapshot, threads: [{ id: 'held', title: 'Held writer', status: 'planning' }] },
    event: { type: 'held' },
  }
})
