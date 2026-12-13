import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { text } from "node:stream/consumers"
import test from "node:test"
import { createVideoApi, parseRange } from "./video-api.js"
import { openWorkspaceStore } from "./workspace-store.js"

const body = { question: "Explain the tides", parts: ["one", "two", "three"] }

function start(t, options) {
  const store = openWorkspaceStore(":memory:")
  store.putProject("p1", { name: "General" })
  const exchange = { id: "a", parentId: null, threadId: "t", messages: [] }
  store.putChat("c1", { projectId: "p1", title: null, selectedId: null, exchanges: [exchange] })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "videos-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const started = []
  const jobs = {
    start(id, request) {
      store.queueVideo(id, 1)
      started.push(request)
    },
    remove: (id) => store.deleteVideo(id),
  }
  const api = createVideoApi({ store, jobs, dir, setup: () => null, ...options })
  const call = (method, pathname, rest) => api({ method, pathname: `/api/videos${pathname}`, ...rest })
  return { store, call, dir, started }
}

const queued = { exchangeId: "a", status: "queued", error: null, seconds: null, createdAt: 1 }

test("a video is started, listed and removed", async (t) => {
  const { call, started } = start(t)
  assert.deepEqual(await call("POST", "/a", { body: { ...body, previous: "What is gravity?" } }), { status: 202, body: { video: queued } })
  assert.deepEqual(started, [{ ...body, previous: "What is gravity?", topic: "Tides" }])
  assert.deepEqual(await call("GET", ""), { status: 200, body: { setup: null, videos: [queued] } })
  assert.deepEqual(await call("DELETE", "/a"), { status: 204 })
  assert.deepEqual(await call("DELETE", "/a"), { status: 204 })
  assert.deepEqual((await call("GET", "")).body.videos, [])
})

test("an automatic video is skipped when it isn't wanted, a pressed one is not", async (t) => {
  const auto = { ...body, auto: true }
  const skipped = { status: 200, body: { video: null } }
  assert.deepEqual(await start(t, { auto: false }).call("POST", "/a", { body: auto }), skipped)
  assert.deepEqual(await start(t, { setup: () => "Install it" }).call("POST", "/a", { body: auto }), skipped)
  const { call, store, started } = start(t)
  assert.deepEqual(await call("POST", "/a", { body: { ...auto, parts: ["one", "two", " "] } }), skipped)
  assert.equal((await call("POST", "/a", { body: auto })).status, 202)
  store.setVideo("a", { status: "failed", error: "No" })
  const response = await call("POST", "/a", { body: auto })
  assert.deepEqual([response.status, response.body.video.status], [200, "failed"])
  assert.equal(started.length, 1)
  assert.equal((await call("POST", "/a", { body: { ...body, parts: ["one"] } })).status, 202)
})

test("a video that can't be made answers with the reason", async (t) => {
  const missing = await start(t, { setup: () => "Install ffmpeg." }).call("POST", "/a", { body })
  assert.deepEqual(missing, { status: 409, body: { error: "Install ffmpeg." } })
  const { call } = start(t)
  assert.equal((await call("POST", "/unsaved", { body })).status, 409)
  for (const bad of [undefined, {}, { ...body, question: " " }, { ...body, parts: "one" }, { ...body, parts: ["x".repeat(40_001)] }]) {
    assert.equal((await call("POST", "/a", { body: bad })).status, 400)
  }
})

test("only the video's own files can be read", async (t) => {
  const { call, dir } = start(t)
  fs.mkdirSync(path.join(dir, "a"))
  for (const name of ["plan.json", "captions.vtt"]) fs.writeFileSync(path.join(dir, "a", name), name)
  assert.equal(await text((await call("GET", "/a/captions.vtt")).stream), "captions.vtt")
  assert.equal((await call("GET", "/a/video.mp4")).status, 404)
  for (const pathname of ["/a/plan.json", "/a/..%2fa%2fplan.json", "/a/b/captions.vtt"]) assert.equal(await call("GET", pathname), null, pathname)
  for (const pathname of ["/../captions.vtt", "/%2e%2e/captions.vtt", "/a%2f..%2fa/captions.vtt"]) {
    assert.equal((await call("GET", pathname)).status, 400, pathname)
  }
  assert.equal((await call("PUT", "/a")).status, 405)
})

test("a file answers range requests", async (t) => {
  const { call, dir } = start(t)
  fs.mkdirSync(path.join(dir, "a"))
  fs.writeFileSync(path.join(dir, "a", "video.mp4"), "0123456789")
  const part = await call("GET", "/a/video.mp4", { range: "bytes=2-4" })
  assert.deepEqual([part.status, part.headers["Content-Range"], part.headers["Content-Length"], await text(part.stream)], [206, "bytes 2-4/10", 3, "234"])
  const past = await call("GET", "/a/video.mp4", { range: "bytes=10-" })
  assert.deepEqual([past.status, past.headers["Content-Range"], past.stream], [416, "bytes */10", undefined])
  const head = await call("HEAD", "/a/video.mp4")
  assert.deepEqual([head.status, head.headers["Content-Length"], head.stream], [200, 10, undefined])
})

test("parseRange", () => {
  for (const [header, expected] of [
    [undefined, null],
    ["bytes=0-0", { start: 0, end: 0 }],
    ["bytes=5-", { start: 5, end: 9 }],
    ["bytes=5-99", { start: 5, end: 9 }],
    ["bytes=-3", { start: 7, end: 9 }],
    ["bytes=-99", { start: 0, end: 9 }],
    ["bytes=-0", "none"],
    ["bytes=10-", "none"],
    ["bytes=4-2", null],
    ["bytes=-", null],
    ["bytes=0-1,4-5", null],
    ["items=0-1", null],
  ]) {
    assert.deepEqual(parseRange(header, 10), expected, header)
  }
})
