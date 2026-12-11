import '@xyflow/react/dist/style.css'
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Controls, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react'
import { BoardAnswer } from '@/components/board-answer'
import { ExchangeView } from '@/components/exchange-view'
import { MARKER_FONT, isLesson } from '@/lib/board'
import { viewOf } from '@/lib/lesson'
import { sketchArrowhead, sketchOutline } from '@/lib/sketch'
import { layoutTree } from '@/lib/tree-layout'

const LESSON_WIDTH = 920
const OLD_ANSWER_WIDTH = 560
const RANK_GAP = 110
const SIBLING_GAP = 130
const GUTTER = 44
const MARGIN = 32
const BoardContext = createContext(null)

const widthOf = (exchange) => (isLesson(exchange) ? LESSON_WIDTH : OLD_ANSWER_WIDTH)

const AnswerNode = memo(function AnswerNode({ id, data }) {
  const { exchange, view, selected, selectedStep, freshStep, paused, running } = data
  const { onMeasure, select, ask, prepareFromCard, notePress } = useContext(BoardContext)
  const ref = useRef(null)

  // Report the real height, so the tree makes room as the answer grows, and where each part sits,
  // so arrows can start from it.
  const report = useCallback(() => {
    const element = ref.current
    if (!element) return
    const marks = {}
    for (const part of element.querySelectorAll('[data-part]'))
      marks[part.dataset.part.split(':').at(-1)] = Math.round(part.offsetTop + Math.min(part.offsetHeight / 2, 60))
    onMeasure(id, { height: element.offsetHeight, marks })
  }, [id, onMeasure])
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
      style={{ width: widthOf(exchange) }}
      // pointer-events-auto: React Flow turns pointer events off on nodes that can't be dragged or selected.
      className="pointer-events-auto relative text-left"
      onPointerMoveCapture={() => prepareFromCard(id)}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="!opacity-0" />
      {view.lesson ? (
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
  // The functions from `chat` are new on every render; this keeps one set, so answers that didn't change don't render.
  const latest = useRef(null)
  latest.current = { select, send, prepareFromCard, notePress }
  const boardContext = useMemo(
    () => ({
      onMeasure,
      select: (...args) => latest.current.select(...args),
      prepareFromCard: (...args) => latest.current.prepareFromCard(...args),
      notePress: (...args) => latest.current.notePress(...args),
      ask: (id, text) => {
        latest.current.select(id)
        latest.current.send(text)
      },
    }),
    [onMeasure],
  )

  const treeKey = state.exchanges.map((exchange) => `${exchange.id}<${exchange.parentId}:${widthOf(exchange)}`).join()
  const heightKey = [...measures].map(([id, { height }]) => `${id}=${height}`).join()
  const positions = useMemo(() => {
    const sizes = new Map(
      state.exchanges.map((exchange) => [exchange.id, { width: widthOf(exchange), height: measures.get(exchange.id)?.height ?? 160 }]),
    )
    return layoutTree(state.exchanges, sizes, { rankGap: RANK_GAP, siblingGap: SIBLING_GAP })
    // Only the tree's shape and the answers' heights move answers; streamed text alone doesn't.
  }, [treeKey, heightKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const positionsRef = useRef(positions)
  positionsRef.current = positions

  const runningId = isRunning ? state.exchanges.at(-1)?.id : null
  const nodes = state.exchanges.map((exchange) => {
    const { id } = exchange
    const selected = id === state.selectedId
    return {
      id,
      type: 'answer',
      position: positions.get(id),
      // Fresh node objects drop React Flow's own measurements, which hides the node and its edges,
      // so hand back the size the answer reported.
      measured: measures.has(id) ? { width: widthOf(exchange), height: measures.get(id).height } : undefined,
      draggable: false,
      selectable: false,
      data: {
        exchange,
        view: viewOf(state, exchange, isRunning),
        selected,
        selectedStep: selected ? state.selectedStep : null,
        freshStep: fresh?.id === id ? fresh.step : null,
        // CopilotKit drops button presses silently while an answer is being written.
        paused: isRunning,
        running: id === runningId,
      },
    }
  })
  const edges = state.exchanges
    .filter(({ parentId }) => parentId !== null && positions.has(parentId))
    .map(({ id, parentId, parentStep }) => {
      const parent = positions.get(parentId)
      const measure = measures.get(parentId)
      const bottom = (measure?.height ?? 160) - 24
      return {
        id: `${parentId}-${id}`,
        source: parentId,
        target: id,
        type: 'followUp',
        data: { from: { x: parent.x, y: parent.y + (measure?.marks[parentStep] ?? bottom) }, to: positions.get(id) },
      }
    })

  // Brings the part in focus, with its drawing, into the space above the question box. A finished
  // answer is shown whole.
  function show(duration) {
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
    const dock = document.querySelector('[data-slot="board-dock"]')?.offsetHeight ?? 0
    const space = container.clientHeight - dock - MARGIN
    const fits = Math.min(1, (clientWidth - 2 * (GUTTER + 12)) / answer.offsetWidth)

    const { view } = lesson
    const partOf = (part) => answer.querySelector(`[data-part="${CSS.escape(`${selectedId}:${part}`)}"]`)
    let target = boxOf(answer)
    let scale = fits
    if (view?.finished) scale = Math.max(0.25, Math.min(fits, (space - MARGIN) / target.height))
    else if (view?.lesson) {
      const part = partOf(view.position) ?? partOf(0)
      target = boxOf(part)
      const drawing = part.closest('.board-row')?.querySelector('.board-drawing')
      const wanted = [drawing && boxOf(drawing), view.position <= 1 && boxOf(partOf(0))].filter(Boolean)
      for (const box of wanted) {
        const both = union(target, box)
        if (both.height * scale <= space - MARGIN) target = both
      }
    }
    // Something taller than the space starts at the top; anything else sits in the middle of it.
    const top = Math.max(MARGIN, MARGIN / 2 + (space - target.height * scale) / 2)
    flow.setViewport(
      { x: clientWidth / 2 - (position.x + answer.offsetWidth / 2) * scale, y: top - (position.y + target.top) * scale, zoom: scale },
      { duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration },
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
