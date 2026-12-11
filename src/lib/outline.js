/** @typedef {{ id: string, depth: number, fork: boolean, label: string }} OutlineRow */

export const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).filter((p) => p?.type === 'text').map((p) => p.text).join(' ')

/**
 * The tree as a depth-first list of the learner's questions. Depth grows only at forks: an only
 * child keeps its parent's depth, so indentation always means a branch started here.
 * @returns {OutlineRow[]}
 */
export function outlineRows(exchanges) {
  const childrenOf = Map.groupBy(exchanges, (exchange) => exchange.parentId)
  const rows = []
  const visit = (exchange, depth, fork) => {
    rows.push({ id: exchange.id, depth, fork, label: textOf(exchange.messages[0]?.content) })
    const children = childrenOf.get(exchange.id) ?? []
    const forks = children.length > 1
    for (const child of children) visit(child, forks ? depth + 1 : depth, forks)
  }
  for (const root of childrenOf.get(null) ?? []) visit(root, 0, false)
  return rows
}
