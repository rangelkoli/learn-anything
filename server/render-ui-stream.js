import { randomUUID } from "node:crypto"
import { surfaceMarker } from "../src/lib/board.js"

const OPEN_FENCE = /^ {0,3}```render_ui[ \t]*\r?$/
const CLOSE_FENCE = /^ {0,3}```[ \t]*\r?$/

/**
 * Splits CLI stdout into AG-UI events: prose becomes text messages, and
 * ```render_ui fences become TOOL_CALL_* events streamed as they arrive. A message keeps its tool
 * calls apart from its text, so a marker in the text holds each visual's place.
 */
export function createRenderUISplitter({ newId = () => randomUUID() } = {}) {
  let state = "prose" // "prose" | "fence"
  let held = "" // trailing partial line that may still turn into a fence marker
  let atLineStart = true
  let messageId = null // reused as parentMessageId for the reply's tool calls
  let textOpen = false
  let toolCallId = null
  // Models miscount the closing brackets of deeply nested one-line JSON, which loses the whole
  // surface. So the fence body's brackets are tracked, its trailing closers are held back, and
  // when the fence closes they are rewritten from the brackets actually left open.
  let owed = [] // closers for the open brackets, innermost last
  let inString = false
  let escaped = false
  let tail = "" // held run of closers and the whitespace between them

  const ensureMessageId = () => (messageId ??= newId())

  function emitText(out, delta) {
    if (!delta) return
    if (!textOpen) {
      if (!delta.trim()) return // whitespace-only prose never opens a message
      out.push({ type: "TEXT_MESSAGE_START", messageId: ensureMessageId(), role: "assistant" })
      textOpen = true
    }
    out.push({ type: "TEXT_MESSAGE_CONTENT", messageId, delta })
  }

  function closeText(out) {
    if (!textOpen) return
    out.push({ type: "TEXT_MESSAGE_END", messageId })
    textOpen = false
  }

  function openFence(out) {
    toolCallId = newId()
    emitText(out, `${surfaceMarker(toolCallId)}\n`)
    closeText(out)
    out.push({ type: "TOOL_CALL_START", toolCallId, toolCallName: "render_ui", parentMessageId: ensureMessageId() })
    state = "fence"
  }

  function closeFence(out, { truncated = false } = {}) {
    // A reply cut off mid-fence stays as written, so it is still reported as truncated.
    const rest = truncated ? tail : owed.reverse().join("") + tail.replace(/[}\]]/g, "")
    if (rest) out.push({ type: "TOOL_CALL_ARGS", toolCallId, delta: rest })
    out.push({ type: "TOOL_CALL_END", toolCallId })
    toolCallId = null
    owed = []
    inString = escaped = false
    tail = ""
    state = "prose"
  }

  function emitBody(out, delta) {
    let emit = ""
    for (const ch of delta) {
      if (inString) {
        emit += ch
        if (escaped) escaped = false
        else if (ch === "\\") escaped = true
        else if (ch === '"') inString = false
      } else if (ch === "}" || ch === "]" || (tail && /\s/.test(ch))) {
        tail += ch
      } else {
        for (const held of tail) if (held === "}" || held === "]") owed.pop()
        emit += tail + ch
        tail = ""
        if (ch === "{") owed.push("}")
        else if (ch === "[") owed.push("]")
        else if (ch === '"') inString = true
      }
    }
    if (emit) out.push({ type: "TOOL_CALL_ARGS", toolCallId, delta: emit })
  }

  function completeLine(out, line) {
    if (state === "prose") {
      if (OPEN_FENCE.test(line)) openFence(out)
      else emitText(out, line + "\n")
    } else if (CLOSE_FENCE.test(line)) {
      closeFence(out)
    } else {
      emitBody(out, line + "\n")
    }
  }

  function partialLine(out, partial) {
    const emit = state === "prose" ? emitText : emitBody
    emit(out, partial)
  }

  return {
    push(chunk) {
      const out = []
      let buf = held + chunk
      held = ""
      let nl
      while ((nl = buf.indexOf("\n")) !== -1) {
        completeLine(out, buf.slice(0, nl))
        buf = buf.slice(nl + 1)
        atLineStart = true
      }
      if (buf) {
        if (atLineStart && (/^ {0,3}`/.test(buf) || /^ {1,3}$/.test(buf))) {
          held = buf
        } else {
          partialLine(out, buf)
          atLineStart = false
        }
      }
      return out
    },
    end() {
      const out = []
      if (held) {
        const rest = held
        held = ""
        if (state === "fence" && CLOSE_FENCE.test(rest)) {
          // the closing marker itself, never body text
        } else {
          partialLine(out, rest)
        }
      }
      if (state === "fence") closeFence(out, { truncated: true })
      closeText(out)
      return out
    },
  }
}
