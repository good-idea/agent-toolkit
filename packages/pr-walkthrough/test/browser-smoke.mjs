// Optional real-browser integration check; Node 22+ provides the WebSocket client.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { render } from '../skills/pr-walkthrough/tool.mjs'

const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const dir = mkdtempSync(join(tmpdir(), 'walkthrough-browser-'))
const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({
  id,
  title: `Node ${id}`,
  summary: `Summary ${id}`,
}))
const html = join(dir, 'walkthrough.html')
writeFileSync(
  html,
  render({
    title: 'Browser smoke',
    views: [{
      id: 'first',
      label: 'First',
      summary: 'A full system overview.',
      nodes,
      edges: [{ source: 'a', target: 'c', label: 'ac' }, { source: 'a', target: 'f', label: 'af' }],
      tour: [{ nodeId: 'a', body: 'First step' }, { nodeId: 'f', body: 'Final step' }],
    }, {
      id: 'second',
      label: 'Second',
      nodes: [nodes[1]],
      edges: [],
      tour: [{ nodeId: 'b', body: 'Other view' }],
    }],
  }),
)
const child = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--remote-debugging-port=0',
  `--user-data-dir=${join(dir, 'profile')}`,
  pathToFileURL(html).href,
], { stdio: ['ignore', 'ignore', 'pipe'] })
let stderr = ''
child.stderr.on('data', chunk => {
  stderr += chunk
})
try {
  let endpoint
  for (let i = 0; i < 100 && !endpoint; i++) {
    endpoint = stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]
    if (!endpoint) await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(endpoint, `Chrome did not start: ${stderr}`)
  const port = new URL(endpoint).port
  let page
  for (let i = 0; i < 100 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p =>
      p.type === 'page' && p.url.startsWith('file:')
    )
    if (!page) await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.ok(page, 'file page not found')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const key = ++id
      pending.set(key, response =>
        response.error ? reject(new Error(response.error.message)) : resolve(response.result))
      ws.send(JSON.stringify({ id: key, method, params }))
    })
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  for (
    let i = 0;
    i < 100 && !await evaluate("document.querySelectorAll('[data-node-id]').length === 6");
    i++
  ) await new Promise(resolve => setTimeout(resolve, 100))
  assert.equal(
    await evaluate("document.querySelector('#view-summary').textContent"),
    'A full system overview.',
  )
  assert.equal(
    await evaluate("document.querySelector('#zoom-in').getAttribute('aria-label')"),
    'Zoom in',
  )
  // Every edge segment must avoid the interior of every unrelated node, including the middle of a row.
  assert.equal(
    await evaluate(`(() => {
    const rects = [...document.querySelectorAll('.node')].map(g => { const r=g.querySelector('rect').getBBox(), m=g.transform.baseVal.consolidate().matrix; return {x:r.x+m.e,y:r.y+m.f,w:r.width,h:r.height} });
    return [...document.querySelectorAll('[data-edge-id]')].every(edge => {
      const p=[...edge.points]; return p.slice(1).every((b,i) => { const a=p[i]; return rects.every(r => !(a.x===b.x ? a.x>r.x && a.x<r.x+r.w && Math.max(a.y,b.y)>r.y && Math.min(a.y,b.y)<r.y+r.h : a.y>r.y && a.y<r.y+r.h && Math.max(a.x,b.x)>r.x && Math.min(a.x,b.x)<r.x+r.w)) })
    })
  })()`),
    true,
  )
  assert.equal(
    await evaluate("document.querySelector('[data-node-id=a] .node-title').textContent"),
    'Node a',
  )
  assert.equal(
    await evaluate("document.querySelector('[data-edge-id]').nextElementSibling.textContent"),
    'ac',
  )
  await evaluate(
    "document.querySelector('[data-node-id=f]').dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}))",
  )
  assert.equal(await evaluate("document.querySelector('#tour').textContent"), 'Final step')
  await evaluate("document.querySelector('#restart').click()")
  await evaluate(
    "document.querySelector('#next').focus(); document.querySelector('#next').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))",
  )
  assert.equal(await evaluate("document.querySelector('#tour').textContent"), 'First step')
  await evaluate("document.querySelector('#next').click()")
  assert.equal(await evaluate("document.querySelector('#tour').textContent"), 'Final step')
  assert.equal(await evaluate("document.querySelector('#details h3').textContent"), 'Node f')
  await evaluate(
    "document.querySelector('#search').value='Summary b'; document.querySelector('#search').dispatchEvent(new Event('input', {bubbles:true}))",
  )
  assert.equal(
    await evaluate("document.querySelector('[data-node-id=a]').classList.contains('dim')"),
    true,
  )
  assert.equal(
    await evaluate("document.querySelector('[data-node-id=b]').classList.contains('dim')"),
    false,
  )
  await evaluate("document.querySelector('#zoom-in').click()")
  assert.match(
    await evaluate("document.querySelector('#layer').getAttribute('transform')"),
    /scale\(1\.2\)/,
  )
  await evaluate(
    "document.querySelector('#canvas').focus(); document.querySelector('#canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))",
  )
  assert.match(
    await evaluate("document.querySelector('#layer').getAttribute('transform')"),
    /translate\(-30 0\)/,
  )
  assert.equal(await evaluate("document.querySelector('#tour').textContent"), 'Final step')
  await evaluate("document.querySelector('[data-graph-id=second]').click()")
  assert.equal(await evaluate("document.querySelector('#tour').textContent"), 'Other view')
  assert.equal(await evaluate("document.querySelector('#search').value"), '')
  // Use real pointer input so pointer capture and coordinate conversion are exercised.
  const box = await evaluate(
    "(() => { const r=document.querySelector('#graph').getBoundingClientRect(); return {x:r.right-20,y:r.bottom-20} })()",
  )
  await send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: box.x,
    y: box.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: box.x - 20,
    y: box.y - 10,
    button: 'left',
    buttons: 1,
  })
  await send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: box.x - 20,
    y: box.y - 10,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
  assert.notEqual(
    await evaluate("document.querySelector('#layer').getAttribute('transform')"),
    'translate(0 0) scale(1)',
  )
  ws.close()
  console.log(
    'Browser smoke passed: SVG routing, overview, tour, search, zoom, keyboard pan, view switching, pointer pan',
  )
} finally {
  child.kill()
  await new Promise(resolve => child.on('exit', resolve))
  rmSync(dir, { recursive: true, force: true })
}
