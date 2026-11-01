import { existsSync, lstatSync } from 'node:fs'
import { git, isShell, maintained, run, splitPaths } from './files.mjs'

const mode = process.argv[2]
if (!['check', 'format', 'format-check'].includes(mode)) throw new Error('Unknown shell check mode')
const files = [...new Set(splitPaths(git(['ls-files', '-co', '--exclude-standard', '-z'])))]
  .filter(maintained)
  .filter((file) => existsSync(file) && lstatSync(file).isFile() && isShell(file))
for (const file of files) {
  if (mode === 'check') run('shellcheck', ['--', file])
  else run('shfmt', [mode === 'format' ? '-w' : '-d', '-i', '2', '-ci', '--', file])
}
