import assert from "node:assert/strict"
import test from "node:test"
import { createCliAgentFactory } from "./cli-agent.js"
import { START_NOW } from "./cli-prompt.js"

const TUTOR = "TUTOR_PROMPT_MARKER"

function setup(chunksByAgent = {}) {
  const calls = { claude: [], codex: [] }
  const make = (name) =>
    async function* (opts) {
      calls[name].push(opts)
      const c = chunksByAgent[name] ?? ["ok"]
      if (c instanceof Error) throw c
      for (const x of c) yield x
    }
  const factory = createCliAgentFactory({ prompt: TUTOR, runners: { claude: make("claude"), codex: make("codex") } })
  return { calls, factory }
}

const ctx = (forwardedProps, messages = [{ id: "1", role: "user", content: "Hi" }]) => ({
  input: { messages, context: [], forwardedProps },
  abortSignal: new AbortController().signal,
})

async function collect(it) {
  const out = []
  for await (const e of it) out.push(e)
  return out
}

test("a Codex model calls only codex, with the model and speed", async () => {
  const { calls, factory } = setup()
  await collect(factory(ctx({ chatModel: "gpt-6.2-astra", chatSpeed: "fast" })))
  assert.equal(calls.claude.length, 0)
  assert.equal(calls.codex.length, 1)
  assert.equal(calls.codex[0].model, "gpt-6.2-astra")
  assert.equal(calls.codex[0].fast, true)
})

test("an unknown model falls back to the default Claude model at standard speed", async () => {
  const { calls, factory } = setup()
  await collect(factory(ctx({ chatModel: "nope", chatSpeed: "fast" })))
  assert.equal(calls.codex.length, 0)
  assert.equal(calls.claude.length, 1)
  assert.equal(calls.claude[0].model, "claude-opus-5-5")
  assert.equal(calls.claude[0].fast, false)
})

test("a model that makes its own pictures is told how, and to start at once", async () => {
  const { calls, factory } = setup()
  for (const chatModel of ["claude-opus-5-5", "gpt-6.2-sol"]) await collect(factory(ctx({ chatModel })))
  for (const [call] of [calls.claude, calls.codex]) {
    assert.ok(call.system.includes("draw picture"))
    assert.equal(call.prompt, `Hi\n\n${START_NOW}`)
  }
})

test("any other model keeps the diagrams", async () => {
  const { calls, factory } = setup()
  for (const chatModel of ["claude-haiku-5-5", "gpt-6-luna"]) await collect(factory(ctx({ chatModel })))
  for (const [call] of [calls.claude, calls.codex]) {
    assert.ok(call.system.includes("draw flow") && !call.system.includes("draw picture"))
    assert.equal(call.prompt, "Hi")
  }
})

test("render_ui fence becomes a TOOL_CALL_START", async () => {
  const { factory } = setup({ claude: ['Hi\n```render_ui\n{"target":"chat","operations":[]}\n```\n'] })
  const events = await collect(factory(ctx({})))
  assert.ok(events.some((e) => e.type === "TOOL_CALL_START" && e.toolCallName === "render_ui"))
  assert.ok(!events.some((e) => String(e.type).startsWith("RUN_")))
})

test("runner receives system with tutor prompt and transcript prompt", async () => {
  const { calls, factory } = setup()
  await collect(factory(ctx({})))
  assert.ok(calls.claude[0].system.includes(TUTOR))
  assert.ok(calls.claude[0].prompt.startsWith("Hi"))
  assert.ok(calls.claude[0].signal)
})

test("runner errors propagate with the same message", async () => {
  const { factory } = setup({ claude: new Error("Claude took too long to answer.") })
  await assert.rejects(collect(factory(ctx({}))), { message: "Claude took too long to answer." })
})

test("no user turn throws Nothing to answer without calling a runner", async () => {
  const { calls, factory } = setup()
  await assert.rejects(collect(factory(ctx({}, []))), { message: "Nothing to answer." })
  assert.equal(calls.claude.length + calls.codex.length, 0)
})

function gated() {
  const releases = []
  const runner = async function* () {
    await new Promise((r) => releases.push(r))
    yield "ok"
  }
  return { runner, releases }
}

test("a third concurrent run throws before spawning; slot frees afterwards", async () => {
  const { runner, releases } = gated()
  let started = 0
  const counting = async function* (o) { started++; yield* runner(o) }
  const factory = createCliAgentFactory({ prompt: TUTOR, runners: { claude: counting, codex: counting }, maxConcurrent: 2 })
  const a = collect(factory(ctx({})))
  const b = collect(factory(ctx({})))
  await new Promise((r) => setImmediate(r))
  await assert.rejects(collect(factory(ctx({}))), { message: "Too many answers are running at once. Try again in a moment." })
  assert.equal(started, 2)
  releases.forEach((r) => r())
  await Promise.all([a, b])
  const c = collect(factory(ctx({})))
  await new Promise((r) => setImmediate(r))
  assert.equal(started, 3)
  releases.forEach((r) => r())
  await c
})

test("a throwing run frees its slot", async () => {
  const boom = async function* () { throw new Error("boom") }
  const factory = createCliAgentFactory({ prompt: TUTOR, runners: { claude: boom, codex: boom }, maxConcurrent: 1 })
  await assert.rejects(collect(factory(ctx({}))), { message: "boom" })
  await assert.rejects(collect(factory(ctx({}))), { message: "boom" })
})
