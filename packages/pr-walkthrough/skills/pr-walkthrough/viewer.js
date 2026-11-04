;(() => {
  const data = JSON.parse(document.querySelector('#walkthrough-data').textContent)
  const $ = selector => document.querySelector(selector)
  const svg = $('#graph')
  const ns = 'http://www.w3.org/2000/svg'
  let viewIndex = 0, stepIndex = 0, selected = null, scale = 1, panX = 0, panY = 0, drag
  const text = (selector, value) => {
    $(selector).textContent = value || ''
  }
  const element = (name, content, parent) => {
    const el = document.createElement(name)
    el.textContent = content
    parent.append(el)
    return el
  }
  const shape = (name, attrs, parent) => {
    const el = document.createElementNS(ns, name)
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
    parent.append(el)
    return el
  }
  const view = () => data.views[viewIndex]
  const transform = () => {
    $('#layer').setAttribute('transform', `translate(${panX} ${panY}) scale(${scale})`)
  }
  function details(node) {
    selected = node.id
    const container = $('#details')
    container.replaceChildren()
    element('h3', node.title, container)
    element('p', node.summary, container)
    for (const detail of node.details || []) element('p', detail, container)
    for (const link of node.links || []) {
      // Validate again in the browser: content is data, not markup or code.
      try {
        if (!/^https?:\/\//i.test(link.url)) continue
        const url = new URL(link.url)
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue
        const a = element('a', link.label, container)
        a.href = url.href
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      } catch { /* skip malformed URLs */ }
    }
    for (const el of svg.querySelectorAll('[data-node-id]')) {
      el.classList.toggle('selected', el.getAttribute('data-node-id') === selected)
    }
  }
  function tour(index) {
    stepIndex = Math.max(0, Math.min(index, view().tour.length - 1))
    const step = view().tour[stepIndex]
    text('#step', `Step ${stepIndex + 1} / ${view().tour.length}`)
    text('#tour', step.body)
    details(view().nodes.find(node => node.id === step.nodeId))
  }
  function render() {
    const v = view()
    selected = null
    scale = 1
    panX = 0
    panY = 0
    $('#views').replaceChildren()
    data.views.forEach((item, index) => {
      const button = element('button', item.label, $('#views'))
      button.dataset.graphId = item.id
      button.setAttribute('aria-pressed', String(index === viewIndex))
      button.onclick = () => {
        viewIndex = index
        $('#search').value = ''
        render()
      }
    })
    text('#view-summary', v.summary)
    svg.replaceChildren()
    const defs = shape('defs', {}, svg)
    const marker = shape('marker', {
      id: 'arrow',
      viewBox: '0 0 10 10',
      refX: '9',
      refY: '5',
      markerWidth: '8',
      markerHeight: '8',
      orient: 'auto-start-reverse',
    }, defs)
    shape('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: '#64748b' }, marker)
    const layer = shape('g', { id: 'layer' }, svg)
    const positions = new Map(
      v.nodes.map((
        node,
        i,
      ) => [node.id, { x: 30 + (i % 3) * 280, y: 40 + Math.floor(i / 3) * 180 }]),
    )
    // Route through the empty row gutters and an outside lane, never through a node.
    const columns = Math.min(3, v.nodes.length)
    const lane = 30 + (columns - 1) * 280 + 250
    const width = lane + 30, height = Math.ceil(v.nodes.length / 3) * 180 + 30
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
    for (const [i, edge] of v.edges.entries()) {
      const a = positions.get(edge.source), b = positions.get(edge.target)
      const ax = a.x + 110, bx = b.x + 110
      const ay = a.y + 110, by = b.y + 110
      const gutterA = a.y + 145, gutterB = b.y + 145
      const points = a.y === b.y
        ? `${ax},${ay} ${ax},${gutterA} ${bx},${gutterB} ${bx},${by}`
        : `${ax},${ay} ${ax},${gutterA} ${lane},${gutterA} ${lane},${gutterB} ${bx},${gutterB} ${bx},${by}`
      shape('polyline', {
        points,
        fill: 'none',
        stroke: '#64748b',
        'stroke-width': 2,
        'marker-end': 'url(#arrow)',
        'data-edge-id': String(i),
      }, layer)
      const label = shape('text', {
        x: (ax + (a.y === b.y ? bx : lane)) / 2,
        y: gutterA - 5,
        'text-anchor': 'middle',
        class: 'edge-label',
      }, layer)
      label.textContent = edge.label
    }
    for (const node of v.nodes) {
      const p = positions.get(node.id),
        group = shape('g', {
          transform: `translate(${p.x} ${p.y})`,
          'data-node-id': node.id,
          tabindex: '0',
          role: 'button',
          'aria-label': node.title,
          class: 'node',
        }, layer)
      shape('rect', { width: 220, height: 110, rx: 8 }, group)
      const title = shape('text', { x: 12, y: 25, class: 'node-title' }, group)
      title.textContent = node.title.length > 28 ? `${node.title.slice(0, 27)}…` : node.title
      const summary = shape('foreignObject', { x: 12, y: 37, width: 196, height: 65 }, group)
      const div = document.createElement('div')
      div.className = 'node-summary'
      div.textContent = node.summary
      summary.append(div)
      const activate = () => {
        const index = v.tour.findIndex(s => s.nodeId === node.id)
        if (index >= 0) tour(index)
        else details(node)
      }
      group.addEventListener('click', activate)
      group.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          activate()
        }
      })
    }
    transform()
    tour(0)
  }
  $('#previous').onclick = () => tour(stepIndex - 1)
  $('#next').onclick = () => tour(stepIndex + 1)
  $('#restart').onclick = () => tour(0)
  $('#fit').onclick = () => {
    scale = 1
    panX = 0
    panY = 0
    transform()
  }
  $('#zoom-in').onclick = () => {
    scale = Math.min(4, scale * 1.2)
    transform()
  }
  $('#zoom-out').onclick = () => {
    scale = Math.max(.3, scale / 1.2)
    transform()
  }
  $('#search').oninput = event => {
    const query = event.target.value.toLowerCase()
    for (const node of view().nodes) {
      const haystack = [
        node.title,
        node.summary,
        ...(node.details || []),
        ...(node.links || []).map(l => l.label),
      ].join(' ').toLowerCase()
      const el = [...svg.querySelectorAll('[data-node-id]')].find(x => x.dataset.nodeId === node.id)
      el.classList.toggle('dim', !!query && !haystack.includes(query))
    }
  }
  svg.addEventListener('pointerdown', event => {
    if (event.target.closest('[data-node-id]')) return
    drag = { x: event.clientX, y: event.clientY, panX, panY }
    svg.setPointerCapture(event.pointerId)
  })
  svg.addEventListener('pointermove', event => {
    if (!drag) return
    // The SVG may be letterboxed; its screen matrix accounts for that scaling.
    const matrix = svg.getScreenCTM()
    if (!matrix) return
    const inverse = matrix.inverse()
    const delta = new DOMPoint(event.clientX - drag.x, event.clientY - drag.y).matrixTransform(
      new DOMMatrix([inverse.a, inverse.b, inverse.c, inverse.d, 0, 0]),
    )
    panX = drag.panX + delta.x
    panY = drag.panY + delta.y
    transform()
  })
  svg.addEventListener('pointerup', () => {
    drag = null
  })
  svg.addEventListener('pointercancel', () => {
    drag = null
  })
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target === $('#canvas') && event.key.startsWith('Arrow')) {
      event.preventDefault()
      if (event.key === 'ArrowLeft') panX += 30
      if (event.key === 'ArrowRight') panX -= 30
      if (event.key === 'ArrowUp') panY += 30
      if (event.key === 'ArrowDown') panY -= 30
      transform()
      return
    }
    if (
      event.target.closest('input, textarea, select, button, a, [contenteditable], [data-node-id]')
    ) return
    if (event.key === 'ArrowRight' || event.key === 'n') tour(stepIndex + 1)
    if (event.key === 'ArrowLeft' || event.key === 'p') tour(stepIndex - 1)
    if (event.key === '/') {
      event.preventDefault()
      $('#search').focus()
    }
  })
  text('#title', data.title)
  text('#summary', data.summary)
  text('#refs', [data.baseRef, data.headRef].filter(Boolean).join(' → '))
  render()
})()
