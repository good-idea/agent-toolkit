import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function git(args, cwd = process.cwd()) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

export function splitPaths(value) {
  return value.split('\0').filter(Boolean)
}

export function maintained(file) {
  return !/(^|\/)(node_modules|\.git|worktrees|dist|build|coverage|target|generated)(\/|$)|\.generated\./
    .test(file)
}

export function isShell(file) {
  return /\.(sh|bash)$/.test(file)
    || /^#![^\n]*\b(ba)?sh\b/.test(readFileSync(file, 'utf8').slice(0, 200))
}

export function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit' })
}
