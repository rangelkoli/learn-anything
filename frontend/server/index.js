import fs from "node:fs/promises"
import http from "node:http"
import path from "node:path"
import { pipeline } from "node:stream/promises"
import url from "node:url"
import { createCopilotNodeHandler } from "@copilotkit/runtime/v2/node"
import { resolveBin } from "./cli-runners.js"
import { createRuntimeHandler } from "./copilotkit.js"
import { isAllowedApiRequest } from "./request-guard.js"
import { createRevisionApi } from "./revision-api.js"
import { createVideoApi } from "./video-api.js"
import { createVideoJobs } from "./video-jobs.js"
import { createWorkspaceApi } from "./workspace-api.js"
import { openWorkspaceStore } from "./workspace-store.js"

const ROOT_DIR = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "..")
const DIST_DIR = path.join(ROOT_DIR, "dist")
// `||`, not `??`: an empty path would open a temporary database that is gone on restart.
const DB_PATH = process.env.LEARN_ANYTHING_DB || path.join(ROOT_DIR, "data", "learn-anything.db")
// Folders in here that the database doesn't know are deleted, so a database of the owner's own choosing
// gets a folder nothing else can be using.
const VIDEO_DIR = process.env.LEARN_ANYTHING_DB ? path.resolve(`${DB_PATH}.videos`) : path.join(ROOT_DIR, "data", "videos")
const MAX_BODY_BYTES = 10 * 1024 * 1024
const SERVE_STATIC = process.argv.includes("--serve-static")
const HOST = process.env.HOST ?? "127.0.0.1"
const PORT = Number(process.env.PORT ?? 8000)

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

const handler = createRuntimeHandler()
const nodeHandler = createCopilotNodeHandler(handler)

await fs.mkdir(path.dirname(DB_PATH), { recursive: true })
const store = openWorkspaceStore(DB_PATH)
const workspaceApi = createWorkspaceApi(store)
const videoJobs = createVideoJobs({ store, dir: VIDEO_DIR })
const videoApi = createVideoApi({ store, jobs: videoJobs, dir: VIDEO_DIR, auto: process.env.VIDEO_AUTO !== "0" })
const revisionApi = createRevisionApi()

for (const name of ["claude", "codex"]) {
  if (!resolveBin(name)) console.warn(`Warning: ${name} CLI not found; set ${name.toUpperCase()}_BIN.`)
}

function sendJsonText(res, status, text) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" })
  res.end(text)
}

const sendJson = (res, status, payload) => sendJsonText(res, status, JSON.stringify(payload))

function resolveDistPath(pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return { status: 400 }
  }
  const rel = decoded.replace(/^\/+/, "") || "index.html"
  const candidate = path.resolve(DIST_DIR, rel)
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return { status: 403 }
  }
  return { filePath: candidate }
}

async function readExistingFile(filePath) {
  try {
    const stat = await fs.stat(filePath)
    if (!stat.isFile()) return null
    return await fs.readFile(filePath)
  } catch {
    return null
  }
}

async function serveStatic(pathname, res) {
  const resolved = resolveDistPath(pathname)
  if (resolved.status === 400) return sendJson(res, 400, { error: "Bad request" })
  if (resolved.status === 403) return sendJson(res, 403, { error: "Forbidden" })

  let targetPath = resolved.filePath
  let body = await readExistingFile(targetPath)

  if (!body && pathname !== "/api" && !pathname.startsWith("/api/")) {
    targetPath = path.join(DIST_DIR, "index.html")
    body = await readExistingFile(targetPath)
  }

  if (!body) {
    return sendJson(res, 404, { error: "Not found" })
  }

  const ext = path.extname(targetPath).toLowerCase()
  const contentType = MIME_TYPES[ext] ?? "application/octet-stream"
  const cacheControl = ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable"
  res.writeHead(200, { "Content-Type": contentType, "Cache-Control": cacheControl })
  res.end(body)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  // ponytail: an oversized body is read to its end and dropped, so the client gets the 413 instead of a
  // reset connection; cut the socket off if this ever listens beyond loopback.
  for await (const chunk of req) {
    size += chunk.length
    if (size <= MAX_BODY_BYTES) chunks.push(chunk)
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString("utf8")
}

async function handleJson(req, res, pathname, api) {
  const text = await readBody(req)
  if (text === null) return sendJson(res, 413, { error: "Request body too large" })
  let body
  try {
    body = text === "" ? undefined : JSON.parse(text)
  } catch {
    return sendJson(res, 400, { error: "Invalid JSON" })
  }
  const result = await api({ method: req.method, pathname, body, range: req.headers.range })
  if (!result) return sendJson(res, 404, { error: "Not found" })
  if (result.headers) {
    res.writeHead(result.status, result.headers)
    if (!result.stream) return res.end()
    // A player that seeks or closes drops the connection halfway. That is no error.
    return pipeline(result.stream, res).catch(() => {})
  }
  if (result.json !== undefined) return sendJsonText(res, result.status, result.json)
  if (result.body === undefined) return res.writeHead(result.status).end()
  sendJson(res, result.status, result.body)
}

async function handleRequest(req, res) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost")
  // The workspace routes expose the learner's chats, so every API route gets the cross-site guard.
  if (pathname.startsWith("/api/") && !isAllowedApiRequest({ host: req.headers.host, origin: req.headers.origin })) {
    return sendJson(res, 403, { error: "Forbidden" })
  }
  if (pathname === "/api/copilotkit" || pathname.startsWith("/api/copilotkit/")) {
    await nodeHandler(req, res)
    return
  }
  if (pathname === "/api/workspace" || pathname.startsWith("/api/workspace/")) {
    await handleJson(req, res, pathname, workspaceApi)
    // A chat or project takes its videos with it.
    if (req.method === "DELETE") videoJobs.sweep()
    return
  }
  if (pathname === "/api/videos" || pathname.startsWith("/api/videos/")) {
    await handleJson(req, res, pathname, videoApi)
    return
  }
  if (pathname.startsWith("/api/revision/")) {
    await handleJson(req, res, pathname, revisionApi)
    return
  }

  if (SERVE_STATIC && (req.method === "GET" || req.method === "HEAD")) {
    await serveStatic(pathname, res)
    return
  }

  sendJson(res, 404, { error: "Not found" })
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error("Unhandled request error:", err)
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" })
    } else {
      res.destroy()
    }
  })
})

server.listen(PORT, HOST, () => {
  console.log(`CopilotKit runtime listening at http://${HOST}:${PORT}`)
})
