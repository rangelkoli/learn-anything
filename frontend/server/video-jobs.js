import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import readline from "node:readline"

const VIDEO_DIR = path.join(import.meta.dirname, "..", "video")
const TIMEOUT_MS = 10 * 60_000
const FINISHED_FILES = new Set(["video.mp4", "captions.vtt"])
const FAILED = "The video couldn't be made. Try again."
const TOO_LONG = "The video took more than 10 minutes to make. Try again."
const RESTARTED = "The server restarted while this video was being made."

/** Its message is a sentence the learner can read. */
export class VideoError extends Error {}

/**
 * @typedef {{ topic: string, question: string, parts: string[], previous?: string }} VideoRequest
 * @typedef {(folder: string, options: { signal: AbortSignal, onStatus: (status: "script" | "voice" | "playable") => void }) => Promise<{ seconds: number }>} Runner
 *   Makes the video of `request.json` in the folder. It settles only once nothing writes there any more,
 *   also when it was aborted.
 */

/** One sentence telling the owner what is missing to make videos, or null. */
export function videoSetup(env = process.env) {
  if (!env.GEMINI_API_KEY) return "Set GEMINI_API_KEY in frontend/.env.local and restart the server to make videos."
  // npm writes this file last, so a half-finished install doesn't count.
  if (!fs.existsSync(path.join(VIDEO_DIR, "node_modules", ".package-lock.json"))) {
    return "Run `npm run setup:video` in the frontend folder to make videos."
  }
  if (!(env.PATH ?? "").split(path.delimiter).some((dir) => dir && fs.existsSync(path.join(dir, "ffmpeg")))) {
    return "Install ffmpeg (on a Mac: `brew install ffmpeg`) and restart the server to make videos."
  }
  return null
}

/** @type {Runner} */
export async function runVideo(folder, { signal, onStatus }) {
  const { PATH, HOME, TMPDIR, GEMINI_API_KEY, TTS_MODEL } = process.env
  // Its own process group, so stopping it stops the ffmpeg it started too. stdin is held open and never
  // written: it ends when this server dies, which tells the child to stop.
  const child = spawn(process.execPath, [path.join(VIDEO_DIR, "run.mjs"), "--job", folder], {
    env: { PATH, HOME, TMPDIR, GEMINI_API_KEY, TTS_MODEL },
    detached: true,
  })
  const closed = new Promise((resolve, reject) => {
    child.once("error", reject)
    child.once("close", resolve)
  })
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGKILL")
    } catch {
      // It has already ended.
    }
  }
  if (signal.aborted) stop()
  signal.addEventListener("abort", stop, { once: true })

  let seconds = null
  let log = ""
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    try {
      const event = JSON.parse(line)
      if (event.status) onStatus(event.status)
      if (event.seconds) seconds = event.seconds
    } catch {
      // Half a line, from a job that was stopped while it wrote.
    }
  })
  child.stderr.setEncoding("utf8").on("data", (text) => {
    log += text
  })
  const code = await closed
  if (code === 0 && seconds) return { seconds }
  if (!signal.aborted) console.error(`Video ${path.basename(folder)} failed:\n${log.trim()}`)
  // 2 is how the job says its last line is for the learner. Any other code is a crash.
  throw code === 2 ? new VideoError(log.trim().split("\n").at(-1)) : new Error(`The video job ended with code ${code}`)
}

/**
 * The lane videos are made in, one at a time. The row in the store says how far each one is; this holds
 * only what is being worked on, so a restart starts from an empty lane.
 *
 * @param {{ store: ReturnType<import("./workspace-store.js").openWorkspaceStore>, dir: string, run?: Runner }} options
 */
export function createVideoJobs({ store, dir, run = runVideo }) {
  // The job that owns each unfinished row. A cancelled job is taken out at once and from then on writes
  // nothing, even while it is still stopping and the same video has been asked for again.
  const jobs = new Map()
  let lane = Promise.resolve()
  let busyFolder = null

  const remove = (name) => fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 3 })

  async function work(job) {
    const owned = () => jobs.get(job.id) === job
    const set = (fields) => owned() && store.setVideo(job.id, fields)
    if (!owned()) return

    busyFolder = job.id
    const folder = path.join(dir, job.id)
    let late = false
    const timer = setTimeout(() => {
      late = true
      job.stop.abort()
    }, TIMEOUT_MS).unref()
    try {
      if (!job.request.resume) remove(job.id)
      fs.mkdirSync(folder, { recursive: true })
      fs.writeFileSync(path.join(folder, "request.json"), JSON.stringify(job.request))
      const { seconds } = await run(folder, { signal: job.stop.signal, onStatus: (status) => set({ status }) })
      if (owned()) {
        set({ status: "ready", seconds })
        for (const name of fs.readdirSync(folder)) if (!FINISHED_FILES.has(name)) fs.rmSync(path.join(folder, name))
      }
    } catch (error) {
      if (owned() && !late && !(error instanceof VideoError)) console.error(`Video ${job.id} failed:`, error)
      set({ status: "failed", error: late ? TOO_LONG : error instanceof VideoError ? error.message : FAILED })
    } finally {
      clearTimeout(timer)
      if (owned()) jobs.delete(job.id)
      busyFolder = null
      sweep()
    }
  }

  /**
   * Makes the jobs and folders match the rows: whatever lost its row, with its chat or by a cancel, is
   * stopped and removed. The folder of a job that is still stopping goes when it has stopped.
   */
  function sweep() {
    const kept = new Set(store.listVideos().map((video) => video.exchangeId))
    for (const [id, job] of jobs) {
      if (kept.has(id)) continue
      jobs.delete(id)
      job.stop.abort()
    }
    for (const name of fs.readdirSync(dir)) if (!kept.has(name) && name !== busyFolder) remove(name)
  }

  fs.mkdirSync(dir, { recursive: true })
  store.failUnfinishedVideos(RESTARTED)
  sweep()

  return {
    sweep,
    /**
     * Queues the exchange's video, unless it is already under way. A failed one goes on from the plan and
     * voice it has.
     * @param {string} id
     * @param {VideoRequest} request
     */
    start(id, request) {
      if (jobs.has(id)) return
      const resume = store.getVideo(id)?.status === "failed"
      store.queueVideo(id)
      const job = { id, request: { ...request, resume }, stop: new AbortController() }
      jobs.set(id, job)
      // One job's trouble must not stop the ones after it.
      lane = lane.then(() => work(job)).catch((error) => console.error(`Video ${id}:`, error))
    },
    /** Cancels or removes the exchange's video. */
    remove(id) {
      store.deleteVideo(id)
      sweep()
    },
  }
}
