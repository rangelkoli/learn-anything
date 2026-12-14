/**
 * Reads an answer written for the whiteboard: parts split by `---` lines, ```draw blocks, markers for
 * interactive visuals, and a closing ```next block of suggested questions. Shared by the browser and
 * the Node server: keep this free of browser-only and Node-only imports.
 *
 * @typedef {{ kind: string, id: string, lines: string[] }} Draw
 * @typedef {{ text: string, draw: Draw | null, surfaces: string[] }} Chunk
 * @typedef {{ chunks: Chunk[], next: string[] }} Answer
 */

export const OPEN_FENCE = /^ {0,3}`{3,}\s*(\S*)\s*(.*?)\s*$/
export const CLOSE_FENCE = /^ {0,3}`{3,}\s*$/
const SEPARATOR = /^ {0,3}-{3,}\s*$/

/** Stands in the text where an interactive visual was written. The id is its render_ui tool call's. */
export const surfaceMarker = (toolCallId) => `[[surface:${toolCallId}]]`
export const SURFACE_MARKER = /^\[\[surface:([^\]]+)\]\]$/

function scan(content) {
  const chunks = []
  const next = []
  let chunk = null
  let fence = null // 'draw' | 'next' | 'code'
  let unnamed = 0
  let offset = 0
  // Everything before this offset belongs to finished parts.
  let completeUntil = 0

  const open = () => (chunk ??= { text: '', draw: null, surfaces: [] })
  function close() {
    if (chunk) {
      chunk.text = chunk.text.trim()
      if (chunk.text || chunk.draw || chunk.surfaces.length) chunks.push(chunk)
    }
    chunk = null
  }

  for (const raw of content.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (fence) {
      if (CLOSE_FENCE.test(line)) {
        if (fence === 'code') chunk.text += `${line}\n`
        fence = null
      } else if (fence === 'draw') chunk.draw.lines.push(line)
      else if (fence === 'next') next.push(line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim())
      else chunk.text += `${line}\n`
    } else if (SEPARATOR.test(line)) {
      close()
      completeUntil = offset
    } else if (OPEN_FENCE.test(line)) {
      const [, info, rest] = OPEN_FENCE.exec(line)
      if (info === 'next') {
        fence = 'next'
        close()
        completeUntil = offset
      } else if (info === 'draw') {
        fence = 'draw'
        // One drawing per part: a second one becomes a part of its own, so it isn't lost.
        if (chunk?.draw) close()
        const [kind = '', ...name] = rest.split(/\s+/)
        open().draw = { kind: kind.toLowerCase(), id: name.join(' ').toLowerCase() || `#${++unnamed}`, lines: [] }
      } else {
        fence = 'code'
        open().text += `${line}\n`
      }
    } else if (SURFACE_MARKER.test(line.trim())) {
      open().surfaces.push(SURFACE_MARKER.exec(line.trim())[1])
    } else if (chunk || line.trim()) {
      open().text += `${line}\n`
    }
    offset += raw.length + 1
  }
  return { chunks, next: next.filter(Boolean).slice(0, 3), close, completeUntil }
}

/**
 * While an answer is still being written its last part is left out, so a part only ever appears whole.
 * @returns {Answer}
 */
export function parseAnswer(content, { complete = true } = {}) {
  const { chunks, next, close } = scan(content)
  if (complete) close()
  return { chunks, next: complete ? next : [] }
}

/** An answer that was cut off, without the part that was being written. */
export const trimAnswer = (content) => content.slice(0, scan(content).completeUntil).trimEnd()

const replies = (exchange) => exchange.messages.filter((message) => message.role === 'assistant')

// Exchanges are replaced, never changed, so an answer is parsed once per exchange.
const parsed = new WeakMap()

/** @returns {Answer} */
export function readAnswer(exchange, isRunning = false) {
  const cached = parsed.get(exchange)
  if (cached?.isRunning === isRunning) return cached.answer
  const content = replies(exchange)
    .map((message) => (typeof message.content === 'string' ? message.content : ''))
    .join('\n\n')
  const answer = parseAnswer(content, { complete: !isRunning })
  parsed.set(exchange, { isRunning, answer })
  return answer
}

/** Answers from before the whiteboard have no step. They show whole, without Next. */
export const isLesson = (exchange) => typeof exchange.step === 'number'

/** An interrupted reply, cut back to its finished parts and the visuals in them. */
export function trimReply(message) {
  if (message.role !== 'assistant' || typeof message.content !== 'string') return message
  const content = trimAnswer(message.content)
  const toolCalls = message.toolCalls?.filter((call) => content.includes(surfaceMarker(call.id)))
  return { ...message, content, ...(toolCalls && { toolCalls }) }
}

/** The stored messages that draw the visual behind a marker. */
export function surfaceMessages(exchange, toolCallId) {
  const call = replies(exchange)
    .flatMap((message) => message.toolCalls ?? [])
    .find(({ id }) => id === toolCallId)
  const ids = new Set(
    [...(call?.function?.arguments ?? '').matchAll(/"surfaceId"\s*:\s*"([^"]+)"/g)].map(([, id]) => `genui:${id}`),
  )
  return exchange.messages.filter((message) => message.role === 'activity' && ids.has(message.id))
}

/**
 * Parts grouped into board rows. Parts that add to the same drawing share its row, with whatever was
 * said in between. Part numbers start at 1.
 * @returns {{ parts: number[], drawing: { kind: string, lines: { text: string, at: number }[] } | null }[]}
 */
export function boardRows(chunks) {
  const key = ({ kind, id }) => `${kind} ${id}`
  const rows = []
  chunks.forEach(({ draw }, index) => {
    const part = index + 1
    const latest = rows.findLastIndex((row) => row.key)
    if (draw && latest !== -1 && rows[latest].key === key(draw)) {
      const between = rows.splice(latest + 1).flatMap((row) => row.parts)
      rows[latest].parts.push(...between, part)
    } else rows.push({ key: draw && key(draw), parts: [part] })
  })
  return rows.map((row) => ({
    parts: row.parts,
    drawing: row.key && {
      kind: chunks[row.parts[0] - 1].draw.kind,
      // Coming back to an older drawing redraws it, so the row is complete by itself.
      lines: chunks.slice(0, row.parts.at(-1)).flatMap(({ draw }, index) =>
        draw && key(draw) === row.key ? draw.lines.map((text) => ({ text, at: index + 1 })) : [],
      ),
    },
  }))
}

/** A part's words without its markup, for the reply hint and for the model. */
export function plainText(text) {
  return text
    .replace(/\[([^\]]+)\]\{\w+\}/g, '$1')
    .replace(/\*\*|\$\$|`/g, '')
    .replace(/^[#>\s-]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The handwriting, as document.fonts.load() takes it. The family is set in style.css. */
export const MARKER_FONT = '21px "Shantell Sans Variable"'

/** Marks the messages that carry a board note, so no other system message reaches the transcript. */
export const NOTE_ID_PREFIX = 'board-note:'

/** What the learner had on the board when they asked the next question, told to the model. */
export function boardNote(exchange, askedAbout) {
  if (!isLesson(exchange)) return null
  const { chunks } = readAnswer(exchange)
  const total = chunks.length
  if (total === 0) return null
  const seen = Math.min(exchange.step, total)
  const unseen = seen < total ? ` They have not seen the rest (${seen + 1} to ${total}) yet.` : ''
  const note = `The answer above has ${total} parts. The learner has seen parts 1 to ${seen}.${unseen}`
  const part = chunks[askedAbout - 1]
  if (!part) return note
  const words = plainText(part.text).slice(0, 200)
  return `${note} Their next question is about part ${askedAbout}${words ? `: "${words}"` : ''}.`
}
