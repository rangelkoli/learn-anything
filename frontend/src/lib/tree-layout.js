import dagre from '@dagrejs/dagre'

/**
 * Top-left positions for a top-to-bottom tree, using each card's measured size.
 * @param {{ id: string, parentId: string | null }[]} exchanges
 * @param {Map<string, { width: number, height: number }>} sizes
 * @returns {Map<string, { x: number, y: number }>}
 */
export function layoutTree(
  exchanges,
  sizes,
  { rankGap = 56, siblingGap = 48, defaultSize = { width: 560, height: 160 } } = {},
) {
  const graph = new dagre.graphlib.Graph()
  graph.setGraph({ rankdir: 'TB', ranksep: rankGap, nodesep: siblingGap })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const { id } of exchanges) graph.setNode(id, { ...defaultSize, ...sizes.get(id) })
  for (const { id, parentId } of exchanges) if (parentId !== null) graph.setEdge(parentId, id)
  dagre.layout(graph)

  // dagre centres each card in its row; top-align them instead, so a short card doesn't float
  // beside a tall one and a growing card keeps its top edge (the camera relies on that).
  const rowHeight = new Map()
  for (const { id } of exchanges) {
    const { y, height } = graph.node(id)
    rowHeight.set(y, Math.max(rowHeight.get(y) ?? 0, height))
  }
  const positions = new Map()
  for (const { id } of exchanges) {
    const { x, y, width } = graph.node(id)
    positions.set(id, { x: x - width / 2, y: y - rowHeight.get(y) / 2 })
  }
  return positions
}
