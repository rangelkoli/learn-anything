#!/usr/bin/env node
// Stands in for the claude CLI in the benchmark: the same answer, in the same small pieces, every run.
//   CLAUDE_BIN=bench/fake-claude.js
const PART = (n) => `Step ${n}: a [key idea]{blue} leads to a [result]{green}, and the cost stays near $$O(\\log n)$$.

\`\`\`draw flow bench-${n}
in: Input ${n} {blue}
fn: The step {red}
out: Output ${n}
in -> fn: goes in
fn -> out: comes out {green}
\`\`\``
const ANSWER = `${[1, 2, 3, 4, 5, 6].map(PART).join("\n\n---\n\n")}\n\n\`\`\`next\nWhat next?\nWhy?\nQuiz me\n\`\`\``
const PIECE = 4
const INTERVAL_MS = 5

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`)

process.stdin.resume()
process.stdin.on("end", () => {
  let offset = 0
  const timer = setInterval(() => {
    if (offset >= ANSWER.length) {
      clearInterval(timer)
      emit({ type: "result", is_error: false, result: "" })
      return
    }
    const text = ANSWER.slice(offset, offset + PIECE)
    offset += PIECE
    emit({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } })
  }, INTERVAL_MS)
})
