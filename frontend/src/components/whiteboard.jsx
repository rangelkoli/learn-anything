import '@xyflow/react/dist/style.css'
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Controls, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, useViewport } from '@xyflow/react'
import { BoardAnswer } from '@/components/board-answer'
import { ExchangeView } from '@/components/exchange-view'
import { useStableHandlers } from '@/hooks/use-stable-handlers'
import { MARKER_FONT, isLesson } from '@/lib/board'
import { viewOf } from '@/lib/lesson'
import { sketchArrowhead, sketchOutline } from '@/lib/sketch'
import { layoutTree } from '@/lib/tree-layout'

const LESSON_WIDTH = 920
const OLD_ANSWER_WIDTH = 740
const RANK_GAP = 110
const SIBLING_GAP = 130
const GUTTER = 44
const MARGIN = 32
// How far past the edge of the screen, in screens, an answer is drawn ahead of the learner getting there.
const OVERSCAN = 0.5
// How far the camera zooms out to keep a part and its drawing in view together. The writing is still easy to read.
const SMALLEST_SCALE = 0.7
const BoardContext = createContext(null)

const widthOf = (exchange) => (isLesson(exchange) ? LESSON_WIDTH : OLD_ANSWER_WIDTH)

// The room an answer gets until it is drawn and measured, from the heights of real answers: a heading
// and the closing suggestions, then so much for each part. A close guess keeps the board from moving
// much when the answer is drawn.
const estimatedHeight = (view) => (view.lesson ? 420 + 265 * view.shown : 700)

const AnswerNode = memo(function AnswerNode({ id, data }) {
  const { exchange, view, selected, selectedStep, freshStep, paused, running, drawn, height } = data
  const { onMeasure, select, ask, prepareFromCard, notePress } = useContext(BoardContext)
  const ref = useRef(null)

  // Report the real height, so the tree makes room as the answer grows, and where each part sits,
  // so arrows can start from it.
  const report = useCallback(() => {
    const element = ref.current
    // Until it is drawn an answer is an empty box of its estimated height, with nothing to measure.
    if (!element || !drawn) return
    const marks = {}
    for (const part of element.querySelectorAll('[data-part]'))
      marks[part.dataset.part.split(':').at(-1)] = Math.round(part.offsetTop + Math.min(part.offsetHeight / 2, 60))
    onMeasure(id, { height: element.offsetHeight, marks })
  }, [id, onMeasure, drawn])
  useLayoutEffect(report)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(report)
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [report])

  return (
    <div
      ref={ref}
      data-answer={id}
      style={{ width: widthOf(exchange), height: drawn ? undefined : height }}
      // pointer-events-auto: React Flow turns pointer events off on nodes that can't be dragged or selected.
      className="pointer-events-auto relative text-left"
      onPointerMoveCapture={() => prepareFromCard(id)}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="!opacity-0" />
      {!drawn ? null : view.lesson ? (
        <BoardAnswer
          exchange={exchange}
          view={view}
          selected={selected}
          selectedStep={selectedStep}
          freshStep={freshStep}
          paused={paused}
          onSelect={(step) => select(id, step)}
          onPress={(step) => notePress(id, step)}
          onAsk={(text) => ask(id, text)}
        />
      ) : (
        <div
          className="nopan cursor-auto"
          aria-current={selected || undefined}
          onClick={() => select(id)}
          onPointerDownCapture={() => notePress(id)}
          onFocusCapture={() => notePress(id)}
        >
          <ExchangeView exchange={exchange} isRunning={running} dimmed={paused} />
        </div>
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="!opacity-0" />
    </div>
  )
})

/** A path through `points` with its corners rounded off. */
function rounded(points, radius = 26) {
  const toward = ([x, y], [tx, ty]) => {
    const length = Math.hypot(tx - x, ty - y) || 1
    const reach = Math.min(radius, length / 2)
    return `${x + ((tx - x) / length) * reach} ${y + ((ty - y) / length) * reach}`
  }
  const bends = points.slice(1, -1).map((point, i) => `L ${toward(point, points[i])} Q ${point.join(' ')} ${toward(point, points[i + 2])}`)
  return `M ${points[0].join(' ')} ${bends.join(' ')} L ${points.at(-1).join(' ')}`
}

/** From the part a question was about, down the margin, to the question's heading. */
const FollowUpEdge = memo(function FollowUpEdge({ id, data }) {
  const { from, to } = data
  const gutter = from.x - GUTTER
  const childGutter = to.x - GUTTER
  const between = to.y - RANK_GAP / 2
  const points =
    Math.abs(gutter - childGutter) < 1
      ? [[from.x - 12, from.y], [gutter, from.y], [gutter, to.y + 20], [to.x - 10, to.y + 20]]
      : [[from.x - 12, from.y], [gutter, from.y], [gutter, between], [childGutter, between], [childGutter, to.y + 20], [to.x - 10, to.y + 20]]
  return (
    <g className="board-edge">
      <path d={sketchOutline(id, rounded(points))} />
      <path d={sketchArrowhead(id, points)} />
    </g>
  )
})

const nodeTypes = { answer: AnswerNode }
const edgeTypes = { followUp: FollowUpEdge }

const union = (a, b) => {
  const left = Math.min(a.left, b.left)
  const top = Math.min(a.top, b.top)
  return { left, top, width: Math.max(a.left + a.width, b.left + b.width) - left, height: Math.max(a.top + a.height, b.top + b.height) - top }
}

function Board({ chat, lesson }) {
  const { state, isRunning, select, send, prepareFromCard, notePress } = chat
  const { fresh, moves } = lesson
  const flow = useReactFlow()
  const containerRef = useRef(null)
  const [measures, setMeasures] = useState(() => new Map())

  const onMeasure = useCallback(
    (id, measure) =>
      setMeasures((prev) => (JSON.stringify(prev.get(id)) === JSON.stringify(measure) ? prev : new Map(prev).set(id, measure))),
    [],
  )
  const stable = useStableHandlers({
    select,
    prepareFromCard,
    notePress,
    ask: (id, text) => {
      select(id)
      send(text)
    },
  })
  const boardContext = useMemo(() => ({ onMeasure, ...stable }), [onMeasure, stable])

  const views = new Map(state.exchanges.map((exchange) => [exchange.id, viewOf(state, exchange, isRunning)]))
  const heightOf = (id) => measures.get(id)?.height ?? estimatedHeight(views.get(id))

  const treeKey = state.exchanges.map((exchange) => `${exchange.id}<${exchange.parentId}:${widthOf(exchange)}`).join()
  const heightKey = [...measures].map(([id, { height }]) => `${id}=${height}`).join()
  const positions = useMemo(() => {
    const sizes = new Map(state.exchanges.map((exchange) => [exchange.id, { width: widthOf(exchange), height: heightOf(exchange.id) }]))
    return layoutTree(state.exchanges, sizes, { rankGap: RANK_GAP, siblingGap: SIBLING_GAP })
    // Only the tree's shape and the answers' heights move answers; streamed text alone doesn't.
  }, [treeKey, heightKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const positionsRef = useRef(positions)
  positionsRef.current = positions

  // An answer is drawn the first time it comes near the screen and stays drawn after that. Opening a
  // long chat draws the few answers in view, not all of them, and an answer the learner has been to
  // keeps what they did in it. The window's size stands in for the board's, which is never larger.
  const { x, y, zoom } = useViewport()
  const reach = { x: (window.innerWidth * OVERSCAN) / zoom, y: (window.innerHeight * OVERSCAN) / zoom }
  const screen = {
    left: -x / zoom - reach.x,
    right: (window.innerWidth - x) / zoom + reach.x,
    top: -y / zoom - reach.y,
    bottom: (window.innerHeight - y) / zoom + reach.y,
  }
  const drawn = useRef(new Set()).current

  // A node, an edge or a list of them stays the same object while what it was made from has not changed.
  // React Flow and the memoized answers skip those, so a token or a step renders one answer, not all.
  // ponytail: nothing is ever dropped; a chat's answers are never removed and each chat has its own board.
  const kept = useRef(new Map()).current
  function keep(key, inputs, make) {
    const last = kept.get(key)
    if (last && last.inputs.length === inputs.length && last.inputs.every((input, i) => Object.is(input, inputs[i]))) return last.value
    const value = make()
    kept.set(key, { inputs, value })
    return value
  }

  const runningId = isRunning ? state.exchanges.at(-1)?.id : null
  const nodeList = state.exchanges.map((exchange) => {
    const { id } = exchange
    const selected = id === state.selectedId
    const { x: left, y: top } = positions.get(id)
    const width = widthOf(exchange)
    const height = heightOf(id)
    if (selected || (left < screen.right && left + width > screen.left && top < screen.bottom && top + height > screen.top)) drawn.add(id)
    const view = views.get(id)
    const selectedStep = selected ? state.selectedStep : null
    const freshStep = fresh?.id === id ? fresh.step : null
    const inputs = [
      exchange, left, top, height, measures.has(id), drawn.has(id), selected, selectedStep, freshStep, isRunning, id === runningId,
      view.lesson, view.running, view.total, view.shown, view.position, view.reached, view.finished,
    ]
    return keep(id, inputs, () => ({
      id,
      type: 'answer',
      position: { x: left, y: top },
      // Fresh node objects drop React Flow's own measurements, which hides the node and its edges,
      // so hand back the size the answer reported.
      measured: measures.has(id) ? { width, height } : undefined,
      draggable: false,
      selectable: false,
      data: {
        exchange,
        view,
        selected,
        selectedStep,
        freshStep,
        // CopilotKit drops button presses silently while an answer is being written.
        paused: isRunning,
        running: id === runningId,
        drawn: drawn.has(id),
        height,
      },
    }))
  })
  const nodes = keep('nodes', nodeList, () => nodeList)
  const edgeList = state.exchanges
    .filter(({ parentId }) => parentId !== null && positions.has(parentId))
    .map(({ id, parentId, parentStep }) => {
      const parent = positions.get(parentId)
      const to = positions.get(id)
      const fromY = parent.y + (measures.get(parentId)?.marks[parentStep] ?? heightOf(parentId) - 24)
      return keep(`${parentId}-${id}`, [parent.x, fromY, to.x, to.y], () => ({
        id: `${parentId}-${id}`,
        source: parentId,
        target: id,
        type: 'followUp',
        data: { from: { x: parent.x, y: fromY }, to },
      }))
    })
  const edges = keep('edges', edgeList, () => edgeList)

  // Brings the part in focus, with its drawing, into the space above the question box. A finished
  // answer is shown whole.
  const landsAt = useRef(0)
  function show(wanted) {
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : wanted
    const container = containerRef.current
    const { selectedId } = state
    const answer = container?.querySelector(`[data-answer="${selectedId}"]`)
    const position = positionsRef.current.get(selectedId)
    if (!answer || !position) return
    const { zoom } = flow.getViewport()
    const origin = answer.getBoundingClientRect()
    const boxOf = (element) => {
      const rect = element.getBoundingClientRect()
      return { left: (rect.left - origin.left) / zoom, top: (rect.top - origin.top) / zoom, width: rect.width / zoom, height: rect.height / zoom }
    }
    const { clientWidth } = container
    // The board runs behind the dock, so the dock's height is not space to show things in.
    const dock = container.parentElement.querySelector('[data-slot="board-dock"]')
    const space = container.clientHeight - (dock?.offsetHeight ?? 0) - MARGIN
    const fits = Math.min(1, (clientWidth - 2 * (GUTTER + 12)) / answer.offsetWidth)

    const { view } = lesson
    const partOf = (part) => answer.querySelector(`[data-part="${CSS.escape(`${selectedId}:${part}`)}"]`)
    let target = boxOf(answer)
    let scale = fits
    if (!view?.lesson || view.finished) scale = Math.max(0.25, Math.min(fits, (space - MARGIN) / target.height))
    else {
      const part = partOf(view.position) ?? partOf(0)
      target = boxOf(part)
      const drawing = part.closest('.board-row')?.querySelector('.board-drawing')
      // Steps back a little when that is what it takes to keep the drawing in view: a part adds to it.
      const both = drawing && union(target, boxOf(drawing))
      const whole = both && (space - MARGIN) / both.height
      if (both && whole >= Math.min(scale, SMALLEST_SCALE)) {
        target = both
        scale = Math.min(scale, whole)
      }
      if (view.position <= 1) {
        const asked = union(target, boxOf(partOf(0)))
        if (asked.height * scale <= space - MARGIN) target = asked
      }
    }
    // Something taller than the space starts at the top; anything else sits in the middle of it.
    const top = Math.max(MARGIN, MARGIN / 2 + (space - target.height * scale) / 2)
    landsAt.current = performance.now() + duration
    flow.setViewport(
      { x: clientWidth / 2 - (position.x + answer.offsetWidth / 2) * scale, y: top - (position.y + target.top) * scale, zoom: scale },
      { duration },
    )
  }
  const showRef = useRef(show)
  useEffect(() => {
    showRef.current = show
  })

  // When the layout moves the selected answer, move the camera with it, so it stays put on screen.
  const previous = useRef({ positions: null, selectedId: null })
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { positions, selectedId: state.selectedId }
    if (!before.positions || before.selectedId !== state.selectedId) return
    const a = before.positions.get(state.selectedId)
    const b = positions.get(state.selectedId)
    if (!a || !b || (a.x === b.x && a.y === b.y)) return
    const { x, y, zoom } = flow.getViewport()
    flow.setViewport({ x: x - (b.x - a.x) * zoom, y: y - (b.y - a.y) * zoom, zoom })
    // That stops a camera on its way somewhere, and answers drawn along the way do move the layout: send it on.
    if (landsAt.current > performance.now())
      requestAnimationFrame(() => landsAt.current && showRef.current(Math.max(0, landsAt.current - performance.now())))
  }, [positions, state.selectedId, flow])

  // The first look jumps into place, and again once the handwriting font has settled the heights.
  const opened = useRef(false)
  useEffect(() => {
    const duration = opened.current ? 450 : 0
    opened.current = true
    // A frame later the new part is on the board and measured.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => showRef.current(duration)))
    return () => cancelAnimationFrame(frame)
  }, [moves])
  useEffect(() => {
    document.fonts.load(MARKER_FONT).then(() => requestAnimationFrame(() => showRef.current(0)))
  }, [])

  return (
    <div ref={containerRef} className="whiteboard min-h-0 flex-1">
      <BoardContext.Provider value={boardContext}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          defaultViewport={{ x: 0, y: 0, zoom: 1 }}
          minZoom={0.15}
          fitViewOptions={{ padding: 0.15 }}
          maxZoom={1.5}
          // Only the learner's own moves carry an event. They take over from a camera still on its way.
          onMoveStart={(event) => {
            if (event) landsAt.current = 0
          }}
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          zoomOnDoubleClick={false}
          // Space is Next.
          panActivationKeyCode={null}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
        >
          <Controls showInteractive={false} position="top-right" />
        </ReactFlow>
      </BoardContext.Provider>
    </div>
  )
}

export default function Whiteboard(props) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  )
}
