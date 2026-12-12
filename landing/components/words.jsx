import { Children, cloneElement } from "react"

// Wraps each word in a span so CSS can bring them in one after another. --i is the word's turn.
export function Words({ children }) {
  let i = 0
  const split = nodes => Children.toArray(nodes).map(node =>
    typeof node === "string"
      ? node.split(" ").flatMap((word, k) => [k > 0 && " ", word && <span className="w" style={{ "--i": i++ }} key={k}>{word}</span>])
      : cloneElement(node, null, split(node.props.children)))
  return split(children)
}
