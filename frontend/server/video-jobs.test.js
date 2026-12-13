import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { VideoError, createVideoJobs, videoSetup } from "./video-jobs.js"
import { openWorkspaceStore } from "./workspace-store.js"

const request = { topic: "Tides", question: "Why are there tides?", parts: ["a", "b", "c"] }
const settled = () => new Promise((resolve) => setImmediate(resolve))

function storeWith(...ids) {
  const store = openWorkspaceStore(":memory:")
  store.putProject("p1", { name: "General" })
  const exchanges = ids.map((id) => ({ id, parentId: null, threadId: id, messages: [] }))
  store.putChat("c1", { projectId: "p1", title: null, selectedId: null, exchanges })
  return store
}

/** Jobs whose videos the test finishes by hand: `runs` holds each one that was started. */
function start(t, store) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "videos-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const runs = []
  const run = (folder, { signal, onStatus }) =>
    new Promise((resolve, reject) => {
      const found = fs.readdirSync(folder)
      const request = JSON.parse(fs.readFileSync(path.join(folder, "request.json"), "utf8"))
      runs.push({ id: path.basename(folder), folder, found, request, signal, onStatus, resolve, reject })
    })
  const jobs = createVideoJobs({ store, dir, run })
  const status = (id) => store.getVideo(id)?.status
  return { jobs, runs, dir, status }
}

test("videos are made one at a time, in the order they were asked for", async (t) => {
  const store = storeWith("a", "b")
  const { jobs, runs, dir, status } = start(t, store)
  jobs.start("a", request)
  jobs.start("b", request)
  jobs.start("a", request)
  await settled()
  assert.deepEqual(runs.map((run) => run.id), ["a"])
  assert.deepEqual(runs[0].request, { ...request, resume: false })

  runs[0].onStatus("script")
  assert.deepEqual([status("a"), status("b")], ["script", "queued"])
  for (const name of ["video.mp4", "captions.vtt", "scenes.json", "0.wav"]) fs.writeFileSync(path.join(runs[0].folder, name), "x")
  runs[0].resolve({ seconds: 71.5 })
  await settled()
  const { seconds, error } = store.getVideo("a")
  assert.deepEqual([status("a"), seconds, error], ["ready", 71.5, null])
  assert.deepEqual(fs.readdirSync(path.join(dir, "a")).sort(), ["captions.vtt", "video.mp4"])
  assert.deepEqual(runs.map((run) => run.id), ["a", "b"])
})

test("cancelling a queued video skips it, cancelling the running one stops it", async (t) => {
  const store = storeWith("a", "b", "c")
  const { jobs, runs, dir } = start(t, store)
  for (const id of ["a", "b", "c"]) jobs.start(id, request)
  await settled()
  jobs.remove("b")
  jobs.remove("a")
  assert.equal(runs[0].signal.aborted, true)
  assert.deepEqual(store.listVideos().map((video) => video.exchangeId), ["c"])
  // The child is still stopping: its folder stays and the next one waits.
  assert.deepEqual(fs.readdirSync(dir), ["a"])
  assert.equal(runs.length, 1)
  runs[0].reject(new Error("killed"))
  await settled()
  assert.deepEqual(runs.map((run) => run.id), ["a", "c"])
  assert.deepEqual(fs.readdirSync(dir), ["c"])
})

test("a video asked for again right after a cancel waits for the old job and starts clean", async (t) => {
  const { jobs, runs, status } = start(t, storeWith("a"))
  jobs.start("a", request)
  await settled()
  jobs.remove("a")
  jobs.start("a", { ...request, topic: "Again" })
  runs[0].onStatus("playable")
  assert.equal(status("a"), "queued")
  fs.writeFileSync(path.join(runs[0].folder, "plan.json"), "old")
  runs[0].reject(new VideoError("Too late to matter"))
  await settled()
  assert.equal(status("a"), "queued")
  assert.equal(runs[1].request.topic, "Again")
  assert.deepEqual(runs[1].found, ["request.json"])
})

test("a failed video says why, and asking again goes on from what it had", async (t) => {
  t.mock.method(console, "error", () => {})
  const store = storeWith("a")
  const { jobs, runs } = start(t, store)
  jobs.start("a", request)
  await settled()
  fs.writeFileSync(path.join(runs[0].folder, "plan.json"), "kept")
  runs[0].reject(new VideoError("Gemini is busy."))
  await settled()
  assert.equal(store.getVideo("a").error, "Gemini is busy.")

  jobs.start("a", request)
  assert.deepEqual([store.getVideo("a").status, store.getVideo("a").error], ["queued", null])
  await settled()
  assert.equal(runs[1].request.resume, true)
  assert.deepEqual(runs[1].found, ["plan.json", "request.json"])
  runs[1].reject(new Error("ENOSPC: internals"))
  await settled()
  assert.equal(store.getVideo("a").error, "The video couldn't be made. Try again.")
})

test("a video that takes too long is stopped and fails", async (t) => {
  const store = storeWith("a")
  const { jobs, runs } = start(t, store)
  t.mock.timers.enable({ apis: ["setTimeout"] })
  jobs.start("a", request)
  await settled()
  t.mock.timers.tick(10 * 60_000 - 1)
  assert.equal(runs[0].signal.aborted, false)
  t.mock.timers.tick(1)
  assert.equal(runs[0].signal.aborted, true)
  runs[0].reject(new Error("killed"))
  await settled()
  assert.match(store.getVideo("a").error, /more than 10 minutes/)
})

test("a restart fails what was being made and removes folders nobody owns", (t) => {
  const store = storeWith("a", "b")
  store.queueVideo("a")
  store.setVideo("a", { status: "playable" })
  store.queueVideo("b")
  store.setVideo("b", { status: "ready", seconds: 60 })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "videos-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const id of ["a", "b", "gone"]) fs.mkdirSync(path.join(dir, id))
  createVideoJobs({ store, dir })
  assert.equal(store.getVideo("a").error, "The server restarted while this video was being made.")
  assert.deepEqual([store.getVideo("b").status, store.getVideo("b").seconds], ["ready", 60])
  assert.deepEqual(fs.readdirSync(dir).sort(), ["a", "b"])
})

test("a chat deleted while its video is made takes the job, the row and the folder with it", async (t) => {
  const store = storeWith("a")
  const { jobs, runs, dir } = start(t, store)
  jobs.start("a", request)
  await settled()
  store.deleteChat("c1")
  jobs.sweep()
  assert.equal(runs[0].signal.aborted, true)
  runs[0].onStatus("playable")
  runs[0].resolve({ seconds: 60 })
  await settled()
  assert.deepEqual(store.listVideos(), [])
  assert.deepEqual(fs.readdirSync(dir), [])
})

test("setup names the first thing that is missing", () => {
  assert.match(videoSetup({ PATH: process.env.PATH }), /GEMINI_API_KEY/)
})
