#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

export function validate(data) {
  const errors = []
  const required = (value, path) => {
    if (typeof value !== 'string' || !value.trim()) errors.push(`${path} must be a nonempty string`)
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['document must be an object']
  }
  const optionalString = (value, path) => {
    if (value !== undefined && typeof value !== 'string') errors.push(`${path} must be a string`)
  }
  required(data.title, 'title')
  optionalString(data.summary, 'summary')
  optionalString(data.baseRef, 'baseRef')
  optionalString(data.headRef, 'headRef')
  if (!Array.isArray(data.views) || !data.views.length) {
    return [...errors, 'views must be a nonempty array']
  }
  const views = new Set()
  for (const [i, view] of data.views.entries()) {
    const path = `views[${i}]`
    if (!view || typeof view !== 'object') {
      errors.push(`${path} must be an object`)
      continue
    }
    required(view.id, `${path}.id`)
    required(view.label, `${path}.label`)
    optionalString(view.summary, `${path}.summary`)
    if (views.has(view.id)) errors.push(`${path}.id is duplicated`)
    views.add(view.id)
    if (!Array.isArray(view.nodes) || !view.nodes.length) {
      errors.push(`${path}.nodes must be nonempty`)
      continue
    }
    const ids = new Set()
    for (const [j, node] of view.nodes.entries()) {
      const p = `${path}.nodes[${j}]`
      if (!node || typeof node !== 'object') {
        errors.push(`${p} must be an object`)
        continue
      }
      required(node.id, `${p}.id`)
      required(node.title, `${p}.title`)
      required(node.summary, `${p}.summary`)
      if (ids.has(node.id)) errors.push(`${p}.id is duplicated`)
      ids.add(node.id)
      if (
        node.details !== undefined
        && (!Array.isArray(node.details) || node.details.some(x => typeof x !== 'string'))
      ) errors.push(`${p}.details must be an array of strings`)
      if (
        node.links !== undefined
        && (!Array.isArray(node.links)
          || node.links.some(x => !x || typeof x.label !== 'string' || !safeUrl(x.url)))
      ) errors.push(`${p}.links must contain labels and safe http(s) URLs`)
    }
    if (!Array.isArray(view.edges)) errors.push(`${path}.edges must be an array`)
    else {for (const edge of view.edges) {
        if (
          !edge || !ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target
          || typeof edge.label !== 'string' || !edge.label.trim()
        ) errors.push(`${path} has an invalid edge`)
      }}
    if (!Array.isArray(view.tour) || !view.tour.length) errors.push(`${path}.tour must be nonempty`)
    else {for (const step of view.tour) {
        if (!step || !ids.has(step.nodeId) || typeof step.body !== 'string' || !step.body.trim()) {
          errors.push(`${path} has an invalid tour step`)
        }
      }}
  }
  return errors
}

export function safeUrl(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false
  try {
    const parsed = new URL(url)
    return ['http:', 'https:'].includes(parsed.protocol) && !!parsed.hostname && !parsed.username
      && !parsed.password
  } catch {
    return false
  }
}

export function diffAnchor(prUrl, path, side, line) {
  if (
    !safeUrl(prUrl) || !path || (side && !['L', 'R'].includes(side))
    || (side && (!Number.isSafeInteger(line) || line < 1)) || (!side && line !== undefined)
  ) throw new Error('Expected PR URL, path, and optional L|R positive-line')
  const url = new URL(prUrl)
  if (url.search || url.hash) throw new Error('PR URL must not contain a query or fragment')
  return `${prUrl.replace(/\/$/, '')}/files#diff-${
    createHash('sha256').update(path).digest('hex')
  }${side ? `${side}${line}` : ''}`
}

export function render(data) {
  const errors = validate(data)
  if (errors.length) throw new Error(errors.join('\n'))
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(
    /&/g,
    '\\u0026',
  )
  const css = readFileSync(join(here, 'style.css'), 'utf8')
  const js = readFileSync(join(here, 'viewer.js'), 'utf8')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PR walkthrough</title><style>${css}</style></head><body><header><h1 id="title"></h1><p id="summary"></p><p id="refs"></p></header><nav id="views" aria-label="Views"></nav><main><section><p id="view-summary"></p><div class="toolbar"><label>Search <input id="search" type="search"></label><button id="zoom-out" aria-label="Zoom out">−</button><button id="zoom-in" aria-label="Zoom in">+</button><button id="fit">Fit view</button></div><div id="canvas" tabindex="0" aria-label="Graph canvas"><svg id="graph" role="group" aria-label="Directed graph"></svg></div><div class="toolbar"><button id="previous">Previous</button><button id="next">Next</button><button id="restart">Restart tour</button><span id="step"></span></div><p id="tour"></p></section><aside><h2>Details</h2><div id="details"></div></aside></main><script type="application/json" id="walkthrough-data">${json}</script><script>${js}</script></body></html>`
}

function main(args) {
  const [command, ...rest] = args
  if (command === 'anchor' && (rest.length === 2 || rest.length === 4)) {
    return console.log(
      diffAnchor(rest[0], rest[1], rest[2], rest[3] === undefined ? undefined : Number(rest[3])),
    )
  }
  if (command === 'validate' && rest.length === 1) {
    const errors = validate(JSON.parse(readFileSync(rest[0], 'utf8')))
    if (errors.length) throw new Error(errors.join('\n'))
    return console.log('Valid walkthrough data')
  }
  if (command === 'generate' && rest.length === 2) {
    const html = render(JSON.parse(readFileSync(rest[0], 'utf8')))
    writeFileSync(rest[1], html, { flag: 'wx' })
    return console.log(`Wrote ${rest[1]}`)
  }
  throw new Error(
    'Usage: node tool.mjs validate data.json | generate data.json output.html | anchor PR_URL PATH [L|R LINE]',
  )
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
