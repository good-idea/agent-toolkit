import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

const name = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const configSchema = z.object({
  packagesDir: z.string().min(1),
  planned: z.array(name),
  retired: z.array(name),
}).strict()

export function resolveScopes(
  packageNames: string[],
  config: z.infer<typeof configSchema>,
): string[] {
  return [
    ...new Set([
      'repo',
      ...packageNames.map((value) => name.parse(value)),
      ...config.planned,
      ...config.retired,
    ]),
  ].sort()
}

/** The calling project's configuration is authoritative; never look beside this package. */
export function loadScopes(cwd = process.cwd()): string[] {
  let text: string
  try {
    text = readFileSync(path.join(cwd, 'task-scopes.json'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const config = configSchema.parse(JSON.parse(text))
  const entries = readdirSync(path.resolve(cwd, config.packagesDir), { withFileTypes: true })
  return resolveScopes(
    entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    config,
  )
}
