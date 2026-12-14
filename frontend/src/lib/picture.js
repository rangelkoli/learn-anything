import { CLOSE_FENCE, OPEN_FENCE } from './board.js'

/**
 * Reads the pictures a model draws itself: the SVG in ```draw picture blocks. Shared by the browser and
 * the Node server: keep this free of browser-only and Node-only imports.
 *
 * @typedef {import('./drawing.js').Line} Line
 * @typedef {{ at: number, desc: string, svg: string }} Layer What one part of the answer drew.
 */

const DESC = /^\s*desc:/i

/** @param {string[]} lines */
function readBlock(lines) {
  const index = lines.findIndex((line) => DESC.test(line))
  return {
    desc: index === -1 ? '' : lines[index].replace(DESC, '').trim(),
    svg: lines.filter((_, i) => i !== index).join('\n'),
  }
}

/**
 * One layer per part, in order. A part that doesn't describe the picture again keeps the description it had.
 * @param {Line[]} lines
 * @returns {Layer[]}
 */
export function readPicture(lines) {
  let latest = ''
  return [...Map.groupBy(lines, ({ at }) => at)].map(([at, part]) => {
    const { desc, svg } = readBlock(part.map(({ text }) => text))
    latest = desc || latest
    return { at, desc: latest, svg }
  })
}

/** A stored answer with each picture's SVG replaced by what it showed, for later questions. */
export function describePictures(content) {
  const kept = []
  let fence = null // 'picture' | 'other'
  let block = []
  function endPicture() {
    const { desc } = readBlock(block)
    kept.push(desc ? `[You drew a picture here: ${desc}]` : '[You drew a picture here.]')
    block = []
  }

  for (const raw of content.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (fence) {
      const closes = CLOSE_FENCE.test(line)
      if (fence === 'other') kept.push(raw)
      else if (closes) endPicture()
      else block.push(line)
      if (closes) fence = null
    } else {
      const [, info, rest] = OPEN_FENCE.exec(line) ?? []
      if (info === 'draw' && /^picture(?!\S)/i.test(rest)) fence = 'picture'
      else {
        if (info !== undefined) fence = 'other'
        kept.push(raw)
      }
    }
  }
  if (fence === 'picture') endPicture()
  return kept.join('\n')
}

// Only a reference to something in the same picture may follow url(. The spaces are CSS's own: \s takes in
// more, and those would begin an address.
const LOADS = /url\((?![ \t\r\n\f]*["']?[ \t\r\n\f]*#)|image\(|image-set\(|src\(/i
const FORBIDDEN_AT_RULE = /@(?!(?:(?:-webkit-)?keyframes|media)(?![\w-]))/i

const FONTS = 'Shantell Sans|Geist|Source Serif 4|JetBrains Mono'
const FONT_NAME = new RegExp(`(["'])(${FONTS})\\1|(?<![\\w"'.#-])(${FONTS})(?=\\s*(?:[,;}!]|$))`, 'gi')

/**
 * CSS from a picture, or '' if it could load something or hide from this check (a backslash can spell
 * url( in escapes). The four fonts the model may name get the names the app bundles them under. A bare
 * name gains quotes, because without them "Source Serif 4" isn't valid CSS.
 */
export function cleanCss(text) {
  if (text.includes('\\') || FORBIDDEN_AT_RULE.test(text) || LOADS.test(text)) return ''
  return text.replace(FONT_NAME, (_, quote = '"', quoted, bare) => `${quote}${quoted ?? bare} Variable${quote}`)
}
