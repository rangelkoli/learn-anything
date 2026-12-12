import dagre from '@dagrejs/dagre'

/**
 * Turns the lines of a ```draw block into shapes at fixed positions. Lines that make no sense are
 * skipped, so one bad line never costs the drawing.
 *
 * @typedef {{ text: string, at: number }} Line `at` is the part of the answer that drew it.
 * @typedef {{ key: string, at: number, color?: string } & (
 *   | { type: 'box', x: number, y: number, width: number, height: number }
 *   | { type: 'line', points: number[][], arrow?: boolean, curved?: boolean }
 *   | { type: 'dot', x: number, y: number }
 *   | { type: 'text', x: number, y: number, lines: string[], anchor: 'start' | 'middle' | 'end', size: number, bold?: boolean, halo?: boolean, cover?: { width: number, height: number } }
 * )} Shape Text is centred vertically on `y`. `cover` blanks out the line under a label.
 * @typedef {{ width: number, height: number, shapes: Shape[] }} Drawing
 */

export const DRAWING_WIDTH = 520
const SIZE = 17
const SMALL = 15
const LEADING = 1.25
const COLOR = /\s*\{(black|blue|red|green)\}\s*$/

// ponytail: widths are estimated from character counts, so layout needs no loaded font and runs in
// tests; measure with a canvas if labels start to outgrow their boxes.
const WIDE = /[ᄀ-ᇿ⺀-鿿가-힯＀-｠]/
const widthOf = (text, size) => [...text].reduce((sum, char) => sum + (WIDE.test(char) ? 1.05 : 0.6), 0) * size

function wrap(text, maxWidth, size) {
  const lines = ['']
  for (const word of text.split(/\s+/)) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (lines.at(-1) && widthOf(longer, size) > maxWidth) lines.push(word)
    else lines[lines.length - 1] = longer
  }
  return lines
}

const textBlock = (text, maxWidth, size = SIZE) => {
  const lines = wrap(text, maxWidth, size)
  return { lines, width: Math.max(...lines.map((line) => widthOf(line, size))), height: lines.length * size * LEADING }
}

function boxed(text) {
  const block = textBlock(text, 140)
  return { lines: block.lines, width: Math.max(80, block.width + 28), height: block.height + 24 }
}

const boxShapes = ({ key, at, color, lines, x, y, width, height }) => [
  { type: 'box', key: `${key}:box`, at, color, x: x - width / 2, y: y - height / 2, width, height },
  { type: 'text', key: `${key}:text`, at, x, y, lines, anchor: 'middle', size: SIZE },
]

/** Takes a trailing `{red}` off a line. */
function colored(text) {
  const color = COLOR.exec(text)?.[1]
  return { text: text.replace(COLOR, '').trim(), color: color === 'black' ? undefined : color }
}

function splitOnce(text, separator) {
  const index = text.indexOf(separator)
  return index === -1 ? [text.trim()] : [text.slice(0, index).trim(), text.slice(index + separator.length).trim()]
}

/** With `tree` set, boxes hang below their one parent on plain lines instead of arrows. */
function layoutFlow(lines, { tree = false } = {}) {
  const nodes = new Map()
  const edges = new Map()
  const parents = new Map()
  const isUnder = (id, above) => id !== undefined && (id === above || isUnder(parents.get(id), above))
  const addNode = (name, at, label, color) => {
    const id = name.toLowerCase()
    const known = nodes.get(id)
    if (!known) nodes.set(id, { id, at, label: label ?? name, color, named: label !== undefined })
    // An arrow may mention a box before the line that labels it.
    else if (label !== undefined && !known.named) Object.assign(known, { label, color, named: true })
    return id
  }
  for (const line of lines) {
    const { text, color } = colored(line.text.replace(/\s*(?:-{1,2}>|→)\s*/g, ' -> '))
    const [head, label] = splitOnce(text, ':')
    const names = head.split('->').map((name) => name.trim())
    if (names.some((name) => !name)) continue
    if (names.length === 1) addNode(head, line.at, label || undefined, color)
    else
      for (let i = 1; i < names.length; i++) {
        const from = addNode(names[i - 1], line.at)
        const to = addNode(names[i], line.at)
        const key = `${from}->${to}`
        if (from === to || edges.has(key)) continue
        // A second parent or a loop would turn the tree into a web, so the first line wins.
        if (tree && (parents.has(to) || isUnder(from, to))) continue
        parents.set(to, from)
        edges.set(key, { key, from, to, at: line.at, label, color })
      }
  }

  const arrange = (rankdir) => {
    const graph = new dagre.graphlib.Graph()
    graph.setGraph({ rankdir, ranksep: 44, nodesep: 28, edgesep: 16, marginx: 8, marginy: 8 })
    for (const node of nodes.values()) graph.setNode(node.id, boxed(node.label))
    for (const { from, to, label } of edges.values()) {
      const block = label && textBlock(label, 110, SMALL)
      graph.setEdge(from, to, block ? { ...block, width: block.width + 10, height: block.height + 6, labelpos: 'c' } : {})
    }
    // Left and right mean something in a tree, so dagre must keep children in the order written.
    dagre.layout(graph, { disableOptimalOrderHeuristic: tree })
    const { width, height } = graph.graph()
    return { graph, width, height, scale: Math.min(1, DRAWING_WIDTH / width, 460 / height) }
  }
  const down = arrange('TB')
  const across = tree ? down : arrange('LR')
  const { graph, width, height } = across.scale >= down.scale ? across : down

  const shapes = [...nodes.values()].flatMap((node) =>
    boxShapes({ ...graph.node(node.id), key: node.id, at: node.at, color: node.color }),
  )
  for (const { key, from, to, at, label, color } of edges.values()) {
    const edge = graph.edge(from, to)
    if (tree) {
      const [parent, child] = [graph.node(from), graph.node(to)]
      const through = label ? [[edge.x, edge.y]] : []
      const points = [[parent.x, parent.y + parent.height / 2], ...through, [child.x, child.y - child.height / 2]]
      shapes.push({ type: 'line', key, at, color, points })
    } else shapes.push({ type: 'line', key, at, color, points: edge.points.map(({ x, y }) => [x, y]), arrow: true, curved: true })
    if (label)
      shapes.push({
        type: 'text', key: `${key}:text`, at, color, x: edge.x, y: edge.y, lines: edge.lines, anchor: 'middle', size: SMALL,
        cover: { width: edge.width, height: edge.height },
      })
  }
  return { width, height, shapes }
}

const overlap = (a, b, gap) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap

function layoutCycle(lines) {
  const steps = lines.map((line, index) => {
    const { text, color } = colored(line.text.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''))
    return { key: `step${index}`, at: line.at, color, ...boxed(text) }
  })
  const count = steps.length
  const angleOf = (index) => -Math.PI / 2 + (index * 2 * Math.PI) / count
  const on = (angle, scale) => ({ x: 140 * scale * Math.cos(angle), y: 100 * scale * Math.sin(angle) })
  let scale = 1
  const place = () => steps.forEach((step, index) => Object.assign(step, on(angleOf(index), scale)))
  place()
  while (count > 1 && scale < 6 && steps.some((a, i) => steps.some((b, j) => i < j && overlap(a, b, 30)))) {
    scale += 0.1
    place()
  }

  const shapes = steps.flatMap(boxShapes)
  const inside = ([x, y], step) => overlap({ x, y, width: 0, height: 0 }, step, 5)
  if (count > 1)
    steps.forEach((from, index) => {
      const to = steps[(index + 1) % count]
      const points = Array.from({ length: 41 }, (_, i) => {
        const { x, y } = on(angleOf(index) + ((i / 40) * 2 * Math.PI) / count, scale)
        return [x, y]
      }).filter((point) => !inside(point, from) && !inside(point, to))
      // The closing arrow belongs to the last step, so the loop closes when that step is drawn.
      if (points.length > 1)
        shapes.push({ type: 'line', key: `arrow${index}`, at: Math.max(from.at, to.at), points: thin(points), arrow: true, curved: true })
    })
  return fit(shapes)
}

// A hand-drawn curve wobbles at every point it passes through, so it gets few of them.
const thin = (points) => [0, 0.25, 0.5, 0.75, 1].map((t) => points[Math.round(t * (points.length - 1))])

/** Moves shapes laid out around the origin into a box that starts at 0,0. */
function fit(shapes, margin = 10) {
  const xs = []
  const ys = []
  for (const shape of shapes) {
    if (shape.type === 'box') {
      xs.push(shape.x, shape.x + shape.width)
      ys.push(shape.y, shape.y + shape.height)
    } else if (shape.type === 'line') {
      for (const [x, y] of shape.points) {
        xs.push(x)
        ys.push(y)
      }
    }
  }
  const dx = margin - Math.min(...xs)
  const dy = margin - Math.min(...ys)
  return {
    width: Math.max(...xs) + dx + margin,
    height: Math.max(...ys) + dy + margin,
    shapes: shapes.map((shape) =>
      shape.type === 'line'
        ? { ...shape, points: shape.points.map(([x, y]) => [x + dx, y + dy]) }
        : { ...shape, x: shape.x + dx, y: shape.y + dy },
    ),
  }
}

function layoutTimeline(lines) {
  const events = lines.map((line) => {
    const { text, color } = colored(line.text)
    const [when, what] = splitOnce(text, text.includes('|') ? '|' : ':')
    return { at: line.at, color, when: what === undefined ? '' : when, what: what ?? when }
  })
  const whens = events.map(({ when }) => textBlock(when, 120))
  const axis = Math.max(...whens.map(({ width }) => width)) + 24
  const shapes = []
  let y = 8
  let previous = null
  events.forEach(({ at, color, what }, index) => {
    const block = textBlock(what, DRAWING_WIDTH - axis - 30)
    const height = Math.max(block.height, whens[index].height) + 26
    const middle = y + height / 2
    if (previous !== null) shapes.push({ type: 'line', key: `line${index}`, at, points: [[axis, previous + 8], [axis, middle - 8]] })
    shapes.push(
      { type: 'dot', key: `dot${index}`, at, color, x: axis, y: middle },
      { type: 'text', key: `when${index}`, at, color, x: axis - 18, y: middle, lines: whens[index].lines, anchor: 'end', size: SIZE, bold: true },
      { type: 'text', key: `what${index}`, at, x: axis + 20, y: middle, lines: block.lines, anchor: 'start', size: SIZE },
    )
    previous = middle
    y += height
  })
  return { width: DRAWING_WIDTH, height: y + 8, shapes }
}

function layoutCompare(lines) {
  const rows = lines.map((line) => ({
    at: line.at,
    cells: line.text.replace(/^\s*\||\|\s*$/g, '').split('|').map((cell) => colored(cell)),
  }))
  const columns = Math.min(3, rows[0].cells.length)
  if (columns < 2) return null
  const columnWidth = DRAWING_WIDTH / columns
  const shapes = []
  let y = 6
  rows.forEach(({ at, cells }, row) => {
    const blocks = cells.slice(0, columns).map((cell) => ({ ...cell, ...textBlock(cell.text, columnWidth - 28) }))
    const height = Math.max(...blocks.map((block) => block.height)) + 18
    blocks.forEach((block, column) => {
      if (!block.text) return
      shapes.push({
        type: 'text', key: `cell${row}:${column}`, at, color: block.color, x: (column + 0.5) * columnWidth, y: y + height / 2,
        lines: block.lines, anchor: 'middle', size: SIZE, bold: row === 0,
      })
    })
    y += height
    if (row === 0) shapes.push({ type: 'line', key: 'rule', at, points: [[8, y], [DRAWING_WIDTH - 8, y]] })
    y += row === 0 ? 6 : 0
  })
  for (let column = 1; column < columns; column++)
    shapes.push({ type: 'line', key: `divider${column}`, at: rows[0].at, points: [[column * columnWidth, 8], [column * columnWidth, y]] })
  return { width: DRAWING_WIDTH, height: y + 8, shapes }
}

const pairs = (text) =>
  [...text.matchAll(/(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)/g)].map(([, x, y]) => [Number(x), Number(y)])

function layoutAxes(lines) {
  const labels = {}
  const curves = []
  const points = []
  for (const { text: raw, at } of lines) {
    const { text, color } = colored(raw)
    const [key, value = ''] = splitOnce(text, ':')
    const [left, right = ''] = splitOnce(value, '|')
    const name = key.toLowerCase()
    if ((name === 'x' || name === 'y') && value) labels[name] ??= { text: value, at }
    else if (name === 'curve') {
      const through = pairs(right || left)
      if (through.length > 1) curves.push({ at, color, label: right ? left : '', through })
    } else if (name === 'point') {
      const [spot] = pairs(left)
      if (spot) points.push({ at, color, label: right, spot })
    }
  }
  const all = [...curves.flatMap(({ through }) => through), ...points.map(({ spot }) => spot)]
  if (all.length === 0) return null

  const plot = { left: 14, top: 34, right: curves.some(({ label }) => label) ? 390 : 500, bottom: 290 }
  const scaleFor = (index, from, to) => {
    const values = all.map((spot) => spot[index])
    const low = Math.min(0, ...values)
    const span = Math.max(0, ...values) - low || 1
    return (value) => from + ((value - low) / span) * (to - from)
  }
  const toX = scaleFor(0, plot.left, plot.right - 24)
  const toY = scaleFor(1, plot.bottom, plot.top + 16)
  const first = Math.min(...lines.map(({ at }) => at))
  // The axes cross at zero, which is the corner unless something is negative.
  const shapes = [
    { type: 'line', key: 'x-axis', at: first, points: [[plot.left, toY(0)], [plot.right, toY(0)]], arrow: true },
    { type: 'line', key: 'y-axis', at: first, points: [[toX(0), plot.bottom], [toX(0), plot.top - 8]], arrow: true },
  ]
  if (labels.x)
    shapes.push({ type: 'text', key: 'x-label', at: labels.x.at, x: (plot.left + plot.right) / 2, y: plot.bottom + 20, lines: [labels.x.text], anchor: 'middle', size: SMALL })
  if (labels.y)
    shapes.push({ type: 'text', key: 'y-label', at: labels.y.at, x: plot.left, y: 12, lines: [labels.y.text], anchor: 'start', size: SMALL })
  let labelBottom = -Infinity
  curves
    .map((curve, index) => ({ ...curve, index, line: curve.through.map(([x, y]) => [toX(x), toY(y)]) }))
    .sort((a, b) => a.line.at(-1)[1] - b.line.at(-1)[1])
    .forEach(({ index, at, color, label, line }) => {
      shapes.push({ type: 'line', key: `curve${index}`, at, color, points: line, curved: true })
      if (!label) return
      // Curves that end together would print their names over each other, so push them apart.
      const block = textBlock(label, DRAWING_WIDTH - plot.right - 4, SMALL)
      const y = Math.max(line.at(-1)[1], labelBottom + block.height / 2 + 4)
      labelBottom = y + block.height / 2
      shapes.push({ type: 'text', key: `curve${index}:text`, at, color, x: Math.min(line.at(-1)[0] + 10, plot.right + 4), y, lines: block.lines, anchor: 'start', size: SMALL })
    })
  points.forEach(({ at, color, label, spot }, index) => {
    const [x, y] = [toX(spot[0]), toY(spot[1])]
    shapes.push({ type: 'dot', key: `point${index}`, at, color, x, y })
    if (!label) return
    const block = textBlock(label, 130, SMALL)
    const above = y - 14 - block.height / 2
    // At the top of the graph the label goes beside the point: below it, it would sit on the curve.
    const place =
      above - block.height / 2 >= plot.top - 10
        ? x < 90 ? { x: x + 8, y: above, anchor: 'start' } : { x, y: above, anchor: 'middle' }
        : x < 160 ? { x: x + 14, y, anchor: 'start' } : { x: x - 14, y, anchor: 'end' }
    shapes.push({ type: 'text', key: `point${index}:text`, at, color, ...place, lines: block.lines, size: SMALL, halo: true })
  })
  return { width: DRAWING_WIDTH, height: plot.bottom + 34, shapes }
}

function layoutArray(lines) {
  const rows = []
  for (const { text: raw, at } of lines) {
    const { text, color } = colored(raw)
    const pointer = /^([^|]+?)\s*(?:-{1,2}>|→)\s*(\d+)$/.exec(text)
    if (pointer) {
      const index = Number(pointer[2])
      // A pointer belongs to the row above it, and has to land on one of its cells.
      if (index < (rows.at(-1)?.cells.length ?? 0)) rows.at(-1).pointers.push({ at, color, index, label: pointer[1] })
      continue
    }
    // A name ends in a colon and a space, so that a cell can still hold "k:1".
    const [, name = '', cells] = /^(?:([^|]*?):\s+)?(.*)$/.exec(raw.trim())
    rows.push({ at, name, cells: cells.replace(/^\||\|$/g, '').split('|').map((cell) => colored(cell)), pointers: [] })
  }
  if (rows.length === 0) return null

  const names = rows.map(({ name }) => textBlock(name, 110, SMALL))
  const left = 8 + (rows.some(({ name }) => name) ? Math.max(...names.map(({ width }) => width)) + 12 : 0)
  const count = Math.max(...rows.map(({ cells }) => cells.length))
  const texts = rows.flatMap(({ cells }) => cells.map(({ text }) => text))
  const widest = (parts) => Math.max(...parts.map((part) => widthOf(part, SIZE)))
  // Long cells wrap to fit the column, but never inside a word.
  const roomy = Math.min(widest(texts) + 22, (DRAWING_WIDTH - left - 8) / count)
  const cellWidth = Math.max(44, roomy, widest(texts.flatMap((text) => text.split(/\s+/))) + 14)
  const centre = (index) => left + (index + 0.5) * cellWidth

  const shapes = []
  for (let index = 0; index < count; index++) {
    const at = Math.min(...rows.filter(({ cells }) => cells.length > index).map((row) => row.at))
    shapes.push({ type: 'text', key: `index${index}`, at, x: centre(index), y: 14, lines: [String(index)], anchor: 'middle', size: SMALL })
  }
  let y = 28
  rows.forEach(({ at, name, cells, pointers }, row) => {
    const blocks = cells.map((cell) => ({ ...cell, ...textBlock(cell.text, cellWidth - 12) }))
    const height = Math.max(names[row].height, ...blocks.map((block) => block.height + 20))
    const middle = y + height / 2
    if (name)
      shapes.push({ type: 'text', key: `name${row}`, at, x: left - 12, y: middle, lines: names[row].lines, anchor: 'end', size: SMALL })
    // Neighbours share an edge, so coloured cells go last to keep all four sides in their colour.
    const order = blocks.map((block, index) => ({ block, index })).sort((a, b) => Boolean(a.block.color) - Boolean(b.block.color))
    for (const { block, index } of order) {
      shapes.push({ type: 'box', key: `cell${row}:${index}`, at, color: block.color, x: left + index * cellWidth, y, width: cellWidth, height })
      if (block.text)
        shapes.push({ type: 'text', key: `cell${row}:${index}:text`, at, x: centre(index), y: middle, lines: block.lines, anchor: 'middle', size: SIZE })
    }
    y += height
    // Pointers at the same cell share one arrow and stack their names under it.
    const stacks = new Map()
    pointers.forEach(({ at: from, color, index, label }, nth) => {
      const top = stacks.get(index)
      const block = textBlock(label, Math.max(cellWidth - 4, 60), SMALL)
      const start = top ?? y + 32
      if (top === undefined)
        shapes.push({ type: 'line', key: `pointer${row}:${nth}`, at: from, color, points: [[centre(index), y + 30], [centre(index), y + 6]], arrow: true })
      shapes.push({ type: 'text', key: `pointer${row}:${nth}:text`, at: from, color, x: centre(index), y: start + block.height / 2, lines: block.lines, anchor: 'middle', size: SMALL })
      stacks.set(index, start + block.height)
    })
    y = Math.max(y, ...stacks.values()) + 16
  })
  return { width: left + count * cellWidth + 8, height: y, shapes }
}

const LAYOUTS = {
  flow: (lines) => layoutFlow(lines),
  tree: (lines) => layoutFlow(lines, { tree: true }),
  cycle: layoutCycle,
  timeline: layoutTimeline,
  compare: layoutCompare,
  array: layoutArray,
  axes: layoutAxes,
}

/**
 * @param {string} kind
 * @param {Line[]} lines
 * @returns {Drawing | null} Null when there is nothing to draw; the notes beside it still show.
 */
export function layoutDrawing(kind, lines) {
  const written = lines.filter(({ text }) => colored(text).text)
  if (!Object.hasOwn(LAYOUTS, kind) || written.length === 0) return null
  const drawing = LAYOUTS[kind](written)
  return drawing?.shapes.length ? drawing : null
}
