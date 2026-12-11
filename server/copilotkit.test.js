import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { createRuntimeHandler } from "./copilotkit.js"

test("GET /api/copilotkit/info returns HTTP 200 JSON exposing default agent", async () => {
  const handler = createRuntimeHandler({ activateChannels: false })
  const response = await handler(new Request("http://localhost/api/copilotkit/info"))

  assert.equal(response.status, 200)
  assert.match(response.headers.get("content-type") ?? "", /application\/json/i)

  const body = await response.json()
  assert.ok(body.agents?.default)
  assert.equal(body.agents.default.name, "default")
})

test("copilotkit.js has no Gemini or Google key references", () => {
  const src = fs.readFileSync(new URL("./copilotkit.js", import.meta.url), "utf8")
  assert.doesNotMatch(src, /gemini/i)
  assert.doesNotMatch(src, /GOOGLE_API_KEY/i)
})
