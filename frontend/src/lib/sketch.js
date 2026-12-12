import rough from 'roughjs'

const generator = rough.generator()

// The same seed gives the same wobble, so a line never jitters when it renders again.
function seedOf(text) {
  let hash = 7
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)) | 0
  return Math.abs(hash) || 1
}

const options = (key) => ({ seed: seedOf(key), roughness: 1.1, bowing: 1.4, strokeWidth: 2.25, disableMultiStroke: true })
const toPath = (drawable) => generator.toPaths(drawable).map(({ d }) => d).join(' ')

export const sketchBox = (key, { x, y, width, height }) => toPath(generator.rectangle(x, y, width, height, options(key)))
export const sketchDot = (key, { x, y }) => toPath(generator.circle(x, y, 9, { ...options(key), roughness: 0.6 }))
export const sketchOutline = (key, d) => toPath(generator.path(d, { ...options(key), preserveVertices: true }))

/** @param {number[][]} points */
export function sketchLine(key, points, { curved = false } = {}) {
  if (points.length === 2 || !curved) return toPath(generator.linearPath(points, options(key)))
  return toPath(generator.curve(points, { ...options(key), roughness: 0.7 }))
}

/** An open arrowhead at the end of `points`. */
export function sketchArrowhead(key, points, size = 12) {
  const [x, y] = points.at(-1)
  const [fromX, fromY] = points.at(-2)
  const angle = Math.atan2(y - fromY, x - fromX)
  const wing = (turn) => [x - size * Math.cos(angle + turn), y - size * Math.sin(angle + turn)]
  return toPath(generator.linearPath([wing(0.45), [x, y], wing(-0.45)], { ...options(key), roughness: 0.6 }))
}
