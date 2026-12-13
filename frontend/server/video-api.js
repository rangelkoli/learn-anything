import fs from "node:fs/promises"
import path from "node:path"
import { z } from "zod"
import { topicTitle } from "../src/lib/outline.js"
import { videoSetup } from "./video-jobs.js"
import { UnknownExchangeError } from "./workspace-store.js"

// The chat takes a question of any length, so a long one is cut here instead of turned down.
const question = z.string().trim().min(1).transform((text) => text.slice(0, 4000))
const startBody = z.object({
  question,
  parts: z.array(z.string().max(40_000)).max(200),
  previous: question.optional(),
  auto: z.boolean().default(false),
})

const EXCHANGE_ID = /^[\w-]{1,200}$/
const FILE_TYPES = {
  ".json": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt; charset=utf-8",
  ".wav": "audio/wav",
}

const LIST = /^\/api\/videos$/
const VIDEO = /^\/api\/videos\/([^/]+)$/
const FILE = /^\/api\/videos\/([^/]+)\/(video\.mp4|captions\.vtt|scenes\.json|\d{1,2}\.wav)$/

const failure = (status, error) => ({ status, body: { error } })

/**
 * The bytes a Range header asks for, both ends included. Null means the whole file, which is also the answer
 * to a header that makes no sense or asks for several ranges. "none" means the file has no such bytes.
 * @returns {{ start: number, end: number } | "none" | null}
 */
export function parseRange(header, size) {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? []
  if (!first && !last) return null
  if (!first) return Number(last) === 0 || size === 0 ? "none" : { start: Math.max(0, size - Number(last)), end: size - 1 }
  const start = Number(first)
  const end = last ? Math.min(Number(last), size - 1) : size - 1
  if (last && Number(last) < start) return null
  return start >= size ? "none" : { start, end }
}

/** A result that carries `headers`, and a `stream` when there is something to send. */
async function readFile(filename, { method, range }) {
  let file
  try {
    file = await fs.open(filename)
  } catch {
    return failure(404, "Not found")
  }
  // Measured and read through one handle: scenes.json may be replaced in between.
  const { size } = await file.stat()
  const headers = { "Content-Type": FILE_TYPES[path.extname(filename)], "Cache-Control": "no-cache", "Accept-Ranges": "bytes" }
  const asked = parseRange(range, size)
  if (asked === "none" || method === "HEAD") {
    await file.close()
    if (asked === "none") return { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } }
  }
  const { start, end } = asked ?? { start: 0, end: Math.max(0, size - 1) }
  return {
    status: asked ? 206 : 200,
    headers: {
      ...headers,
      "Content-Length": asked ? end - start + 1 : size,
      ...(asked && { "Content-Range": `bytes ${start}-${end}/${size}` }),
    },
    ...(method === "GET" && { stream: file.createReadStream({ start, end }) }),
  }
}

/**
 * The video routes as a function of the request, like the workspace routes. Resolves to null for any other
 * path. `auto` is whether videos nobody pressed a button for may be made.
 */
export function createVideoApi({ store, jobs, dir, auto: autoAllowed = true, setup = videoSetup }) {
  function start(id, body) {
    const { auto, ...request } = startBody.parse(body)
    const existing = store.getVideo(id)
    const missing = setup()
    if (auto) {
      const skip = !autoAllowed || missing || existing || request.parts.filter((part) => part.trim()).length < 3
      if (skip) return { status: 200, body: { video: existing } }
    } else if (missing) return failure(409, missing)
    jobs.start(id, { ...request, topic: topicTitle(request.question) })
    return { status: 202, body: { video: store.getVideo(id) } }
  }

  const list = () => ({ status: 200, body: { setup: setup(), videos: store.listVideos() } })
  const remove = (id) => {
    jobs.remove(id)
    return { status: 204 }
  }
  const file = (id, name, request) => readFile(path.join(dir, id, name), request)

  const routes = [
    { method: "GET", pattern: LIST, handle: list },
    { method: "POST", pattern: VIDEO, handle: (id, _name, { body }) => start(id, body) },
    { method: "DELETE", pattern: VIDEO, handle: remove },
    { method: "GET", pattern: FILE, handle: file },
    { method: "HEAD", pattern: FILE, handle: file },
  ]

  return async (request) => {
    const known = routes.filter((route) => route.pattern.test(request.pathname))
    if (known.length === 0) return null
    const route = known.find((candidate) => candidate.method === request.method)
    if (!route) return failure(405, "Method not allowed")
    const [, id, name] = route.pattern.exec(request.pathname)
    if (id !== undefined && !EXCHANGE_ID.test(id)) return failure(400, "Malformed id in the path")
    try {
      return await route.handle(id, name, request)
    } catch (error) {
      if (error instanceof z.ZodError) return failure(400, z.prettifyError(error))
      if (error instanceof UnknownExchangeError) return failure(409, "This answer isn't saved yet. Try again in a moment.")
      throw error
    }
  }
}
