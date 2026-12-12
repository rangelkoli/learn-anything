import assert from "node:assert/strict"
import test from "node:test"
import { createRevisionApi } from "./revision-api.js"

const replying = (reply, seen = []) => ({
  async *claude(options) {
    seen.push(options)
    yield reply
  },
})
const quiz = { title: "Tides", cards: [{ question: "Why are there tides?", explanation: "The Moon pulls the sea." }] }
const check = { question: "What pulls the sea?", reference: "The Moon's gravity.", answer: "the moon" }
const post = (api, pathname, body) => api({ method: "POST", pathname, body })

test("a quiz is read out of a reply wrapped in prose and a code fence", async () => {
  const seen = []
  const questions = [{ question: "What if there were no Moon?", answer: "Much weaker tides.", hint: "Think of what pulls." }]
  const api = createRevisionApi({ runners: replying(`Here you go:\n\`\`\`json\n${JSON.stringify({ questions })}\n\`\`\``, seen) })
  assert.deepEqual(await post(api, "/api/revision/quiz", quiz), { status: 200, body: { questions } })
  assert.match(seen[0].prompt, /The Moon pulls the sea\./)
  assert.match(seen[0].prompt, /Write 3 questions/)
})

test("an answer is checked by the agent's lightest model", async () => {
  const seen = []
  const api = createRevisionApi({ runners: replying('{"verdict":"correct","feedback":"Yes."}', seen) })
  assert.deepEqual(await post(api, "/api/revision/check", check), { status: 200, body: { verdict: "correct", feedback: "Yes." } })
  assert.equal(seen[0].model, "claude-haiku-5-5")
})

test("a bad request is a 400 and never reaches the model", async () => {
  const seen = []
  const api = createRevisionApi({ runners: replying("{}", seen) })
  assert.equal((await post(api, "/api/revision/check", { ...check, answer: "  " })).status, 400)
  assert.equal((await post(api, "/api/revision/quiz", { ...quiz, cards: [] })).status, 400)
  assert.equal(seen.length, 0)
})

test("an unreadable reply and a failed run are both a 502 with a message", async (t) => {
  t.mock.method(console, "error", () => {})
  const garbled = createRevisionApi({ runners: replying('{"verdict":"maybe"}') })
  assert.equal((await post(garbled, "/api/revision/check", check)).status, 502)
  const broken = createRevisionApi({ runners: { async *claude() { throw new Error("Claude Code isn't installed on the server.") } } })
  assert.deepEqual(await post(broken, "/api/revision/check", check), {
    status: 502,
    body: { error: "Claude Code isn't installed on the server." },
  })
})

test("other paths and methods are left alone", async () => {
  const api = createRevisionApi({ runners: replying("{}") })
  assert.equal(await post(api, "/api/workspace", {}), null)
  assert.equal((await api({ method: "GET", pathname: "/api/revision/quiz" })).status, 405)
})
