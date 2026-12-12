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

export function topicTitle(prompt) {
  const question = prompt.trim().replace(/\s+/g, ' ')
  const answer = question.match(/^I answered .+?\. answer: (.+)$/i)
  if (answer) return `Answer: ${answer[1]}`
  const topic = question
    .replace(/^(?:please )?(?:draw a diagram of|show (?:me )?(?:an? )?(?:explorable |interactive )?diagram of|explain|teach me about|quiz me (?:with .*? questions? )?(?:on|about)|create a study plan for|visualize) (?:the )?/i, '')
    .split(/, then | using radio buttons\b| and its parts\b|\. (?=[A-Z])/)[0]
    .replace(/[.?!]$/, '') || question
  const label = topic.length > 48 ? topic.slice(0, 46).replace(/\s+\S*$/, '') + '…' : topic
  return topic === question ? label : label.charAt(0).toUpperCase() + label.slice(1)
}
