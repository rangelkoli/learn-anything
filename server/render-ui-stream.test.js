import assert from "node:assert/strict"
import test from "node:test"
import { createRenderUISplitter } from "./render-ui-stream.js"

function makeRun() {
  let n = 0
  return (chunks) => {
    const s = createRenderUISplitter({ newId: () => `id${++n}` })
    return [...chunks.flatMap((c) => s.push(c)), ...s.end()]
  }
}
const run = makeRun()
const written = (ev) => ev.filter((e) => e.type === "TEXT_MESSAGE_CONTENT").map((e) => e.delta).join("")
// The marker holds the visual's id, which differs between runs.
const text = (ev) => written(ev).replace(/\[\[surface:[^\]]+\]\]/g, "[[surface]]")
const args = (ev) => ev.filter((e) => e.type === "TOOL_CALL_ARGS").map((e) => e.delta).join("")
const types = (ev) => ev.map((e) => e.type)
const oneFence = 'Intro\n```render_ui\n{"target":"chat","operations":[]}\n```\nOutro'

test("prose only", () => {
  const ev = run(["Hello ", "world"])
  assert.deepEqual(types(ev), ["TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_END"])
  assert.deepEqual(ev.map((e) => e.delta).filter(Boolean), ["Hello ", "world"])
  assert.equal(new Set(ev.map((e) => e.messageId)).size, 1)
})

test("one fence", () => {
  const ev = run([oneFence])
  assert.equal(args(ev), '{"target":"chat","operations":[]}\n'.trimEnd() + "\n")
  assert.equal(JSON.parse(args(ev)).target, "chat")
  const t = types(ev)
  assert.deepEqual(t.filter((x) => !x.endsWith("CONTENT") && !x.endsWith("ARGS")), [
    "TEXT_MESSAGE_START", "TEXT_MESSAGE_END", "TOOL_CALL_START", "TOOL_CALL_END", "TEXT_MESSAGE_START", "TEXT_MESSAGE_END",
  ])
  assert.ok(t.indexOf("TEXT_MESSAGE_END") < t.indexOf("TOOL_CALL_START"))
  assert.match(text(ev), /Intro/)
  assert.match(text(ev), /Outro/)
  assert.ok(!ev.some((e) => e.delta?.includes("```")))
  const start = ev.find((e) => e.type === "TOOL_CALL_START")
  assert.equal(start.toolCallName, "render_ui")
  assert.equal(start.parentMessageId, ev[0].messageId)
})

test("two fences", () => {
  const ev = run(["```render_ui\n{}\n```\n```render_ui\n{}\n```\n"])
  const ids = ev.filter((e) => e.type === "TOOL_CALL_START").map((e) => e.toolCallId)
  assert.equal(ids.length, 2)
  assert.notEqual(ids[0], ids[1])
})

test("marker split across chunks", () => {
  const whole = run([oneFence])
  const split = run([...oneFence])
  assert.equal(text(split), text(whole))
  assert.equal(args(split), args(whole))
  assert.equal(split.filter((e) => e.type === "TOOL_CALL_START").length, 1)
})

test("a marker on its own line holds the place of each visual", () => {
  const ev = run(["One\n```render_ui\n{}\n```\n---\n```render_ui\n{}\n```\n"])
  const [a, b] = ev.filter((e) => e.type === "TOOL_CALL_START").map((e) => e.toolCallId)
  assert.equal(written(ev), `One\n[[surface:${a}]]\n---\n[[surface:${b}]]\n`)
})

test("other code fences stay prose", () => {
  const input = "```js\nx()\n```"
  const ev = run([input])
  assert.equal(text(ev), input)
  assert.ok(!types(ev).some((t) => t.startsWith("TOOL_CALL")))
  assert.equal(text(run([...input])), input)
})

test("ends inside a fence", () => {
  const ev = run(['```render_ui\n{"target":'])
  assert.equal(types(ev).at(-1), "TOOL_CALL_END")
  assert.equal(args(ev), '{"target":')
})

test("indented render_ui fence (open and close) is a tool call", () => {
  const input = 'Intro\n  ```render_ui\n{"a":1}\n   ```\nOutro'
  for (const ev of [run([input]), run([...input])]) {
    assert.equal(args(ev), '{"a":1}\n')
    assert.ok(types(ev).includes("TOOL_CALL_START"))
    assert.equal(text(ev), "Intro\n[[surface]]\nOutro")
  }
})

test("indented prose is unaffected", () => {
  const input = "   hello\n    ```render_ui\nx"
  const ev = run([...input])
  assert.equal(text(ev), input)
  assert.ok(!types(ev).some((t) => t.startsWith("TOOL_CALL")))
})

test("miscounted closing brackets are rewritten from the open ones", () => {
  const body = '{"target":"chat","operations":[{"createSurface":{"components":[{"id":"root","text":"a ] } \\" b","parts":[{"linksTo":[]}]'
  const right = body + "}]}}]}"
  // Too few, too many, and pretty-printed closers, as models have produced them.
  for (const tail of ["}}}]}", "}}]}}]}", "}\n  ]\n}}]\n}"]) {
    for (const chunks of [[`\`\`\`render_ui\n${body}${tail}\n\`\`\`\n`], [...`\`\`\`render_ui\n${body}${tail}\n\`\`\`\n`]]) {
      assert.deepEqual(JSON.parse(args(run(chunks))), JSON.parse(right))
    }
  }
  const twice = run([`\`\`\`render_ui\n{"a":[1}\n\`\`\`\n\`\`\`render_ui\n{"b":2}\n\`\`\`\n`]).filter((e) => e.type === "TOOL_CALL_ARGS")
  assert.equal(twice.map((e) => e.delta).join(""), '{"a":[1]}\n{"b":2}\n')
})
