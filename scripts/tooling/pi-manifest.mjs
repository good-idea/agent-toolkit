import { loadSkills } from '@earendil-works/pi-coding-agent'
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

const types = ['skills', 'prompts', 'extensions', 'themes']
const root = process.cwd()
const manifestPath = path.join(root, 'package.json')
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const within = (parent, child) => child === parent || child.startsWith(`${parent}${path.sep}`)

function generate() {
  const manifest = readJson(manifestPath)
  const resources = Object.fromEntries(types.map((type) => [type, []]))
  const seen = Object.fromEntries(types.map((type) => [type, []]))
  function add(type, absolute, label) {
    if (!existsSync(absolute)) throw new Error(`Missing ${type} target: ${label}`)
    const real = realpathSync(absolute)
    for (const previous of seen[type]) {
      if (within(previous.real, real) || within(real, previous.real)) {
        throw new Error(`Overlapping ${type} registrations: ${previous.label} and ${label}`)
      }
    }
    seen[type].push({ real, label })
    resources[type].push(`./${path.relative(root, absolute).split(path.sep).join('/')}`)
  }
  for (const type of types) {
    if (existsSync(path.join(root, type))) {
      throw new Error(`Unregistered root resource directory: ./${type}; move it into a package`)
    }
  }
  const packages = path.join(root, 'packages', 'pi-cli')
  if (existsSync(packages)) {
    for (
      const entry of readdirSync(packages, { withFileTypes: true }).sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      )
    ) {
      if (!entry.isDirectory()) continue
      const packageDir = path.join(packages, entry.name)
      const file = path.join(packageDir, 'package.json')
      if (!existsSync(file)) continue
      const pi = readJson(file).pi
      if (pi === undefined) continue
      if (!pi || typeof pi !== 'object' || Array.isArray(pi)) {
        throw new Error(`Invalid pi manifest: ${file}`)
      }
      for (const type of types) {
        if (pi[type] === undefined) continue
        if (!Array.isArray(pi[type])) throw new Error(`${file}: pi.${type} must be an array`)
        for (const target of pi[type]) {
          if (
            typeof target !== 'string' || !target.startsWith('./')
            || [...'*?![]{}'].some((char) => target.includes(char))
          ) throw new Error(`${file}: use explicit relative paths for pi.${type}`)
          const absolute = path.resolve(packageDir, target)
          if (
            !within(packageDir, absolute) || !existsSync(absolute)
            || !within(realpathSync(packageDir), realpathSync(absolute))
          ) throw new Error(`${file}: missing or outside-package target: ${target}`)
          if (
            type === 'extensions'
            && (!statSync(absolute).isFile() || !/\.[cm]?[jt]s$/.test(absolute))
          ) throw new Error(`${file}: extensions must be explicit JS/TS files: ${target}`)
          add(type, absolute, `${file}: ${target}`)
        }
      }
    }
  }
  const skills = loadSkills({
    cwd: root,
    agentDir: root,
    includeDefaults: false,
    skillPaths: resources.skills,
  })
  const failures = skills.diagnostics
  if (failures.length) {
    throw new Error(
      `Skill discovery failed:\n${
        failures.map((item) =>
          `- ${item.path ?? 'unknown path'}: ${item.message}${
            item.collision ? ` (first: ${item.collision.winnerPath})` : ''
          }`
        ).join('\n')
      }`,
    )
  }
  const promptNames = new Map()
  for (const item of resources.prompts) {
    const target = path.resolve(root, item)
    const files = statSync(target).isDirectory()
      ? readdirSync(target).map((name) => path.join(target, name))
      : [target]
    for (const file of files) {
      if (!file.endsWith('.md') || !statSync(file).isFile()) continue
      const name = path.basename(file, '.md')
      if (promptNames.has(name)) {
        throw new Error(`Prompt name collision: ${name} (${promptNames.get(name)}, ${file})`)
      }
      promptNames.set(name, file)
    }
  }
  manifest.pi ??= {}
  for (const type of types) {
    if (resources[type].length || type in manifest.pi) manifest.pi[type] = resources[type]
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
}

try {
  if (process.argv.slice(2).some((arg) => arg !== '--check')) {
    throw new Error('Usage: node scripts/tooling/pi-manifest.mjs [--check]')
  }
  const generated = generate()
  if (process.argv.includes('--check')) {
    if (readFileSync(manifestPath, 'utf8') !== generated) {
      throw new Error('Root Pi manifest is out of date; run pnpm pi:generate')
    }
  } else if (readFileSync(manifestPath, 'utf8') !== generated) {
    writeFileSync(manifestPath, generated)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
