import katexLib from 'katex'
import { createElement } from 'react'
import { defaultRehypePlugins } from 'streamdown'

const { raw, sanitize, katex, harden } = defaultRehypePlugins

/**
 * Models usually write a standalone formula as `$$...$$` on one line, which markdown reads as
 * inline math. A formula alone in its paragraph is typeset as a display formula instead.
 */
function loneMathIsDisplay() {
  const walk = (node) => {
    const children = node.children ?? []
    children.forEach(walk)
    const [only] = children
    const classes = only?.properties?.className
    if (node.tagName === 'p' && children.length === 1 && only.tagName === 'code' && classes?.includes('language-math')) {
      // The class rehype-katex reads to pick display mode.
      classes.push('math-display')
    }
  }
  return walk
}

/**
 * Streamdown 1.x typesets math and then sanitizes, which strips KaTeX's class names and leaves
 * every formula as raw text. Sanitize the model's HTML first, then typeset.
 */
export const REHYPE_PLUGINS = [raw, sanitize, loneMathIsDisplay, katex, harden]

const COLORED_WORDS = /\[([^\]]+)\]\{(blue|red|green)\}/

/** `[gravity]{red}` writes a word in a marker colour, to tie it to the matching piece of a drawing. */
function colorWords() {
  const walk = (node) => {
    if (!node.children || node.tagName === 'code' || node.tagName === 'pre') return
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text') {
        walk(child)
        return child
      }
      // split() with two groups gives text, words, colour, text, words, colour, ..., text.
      const pieces = child.value.split(COLORED_WORDS)
      const nodes = []
      for (let i = 0; i < pieces.length; i += 3) {
        if (pieces[i]) nodes.push({ type: 'text', value: pieces[i] })
        if (i + 2 < pieces.length)
          nodes.push({
            type: 'element',
            tagName: 'span',
            properties: { className: [`marker-${pieces[i + 2]}`] },
            children: [{ type: 'text', value: pieces[i + 1] }],
          })
      }
      return nodes
    })
  }
  return walk
}

/** For notes on the whiteboard. After sanitizing, which would strip the colour's class. */
export const BOARD_REHYPE_PLUGINS = [raw, sanitize, colorWords, loneMathIsDisplay, katex, harden]

// Generative UI strings (diagram labels, summaries) are plain text, not markdown, so only
// $$...$$ spans are typeset. Returns React children.
export function renderInlineMath(text) {
  return String(text ?? '')
    .split(/\$\$([^$]+)\$\$/)
    .map((part, i) =>
      i % 2
        ? createElement('span', {
            key: i,
            dangerouslySetInnerHTML: { __html: katexLib.renderToString(part, { throwOnError: false, trust: false }) },
          })
        : part,
    )
}
