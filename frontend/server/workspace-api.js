import { z } from "zod"
import { UnknownProjectError } from "./workspace-store.js"

const id = z.string().min(1).max(200)
const name = z.string().trim().min(1).max(200)
// Which part of an answer; null for answers from before the whiteboard.
const step = z.number().int().min(1).nullable().default(null)

function isDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

const dateKey = z.string().refine(isDateKey, "Invalid calendar date (expected YYYY-MM-DD)")
const revisionRating = z.enum(["again", "hard", "good", "easy"])
const revisionHistoryEntry = z.object({
  date: dateKey,
  rating: revisionRating,
  intervalDays: z.number().int().min(1).max(3650),
})
const revisionSchedule = z.object({
  nextDate: dateKey,
  intervalDays: z.number().int().min(1).max(3650),
  ease: z.number().min(1.3).max(3.0),
  repetitions: z.number().int().min(0).max(10000),
  lastReviewedAt: dateKey.nullable().default(null),
  history: z.array(revisionHistoryEntry).max(100).default([]),
  // The questions written for the next review, and how long the lesson was when they were written.
  quiz: z
    .object({
      exchangeCount: z.number().int().min(1),
      questions: z.array(z.object({ question: z.string().max(2000), answer: z.string().max(4000), hint: z.string().max(2000) })).min(1).max(8),
    })
    .optional(),
})

const projectBody = z.object({ name })
const chatBody = z.object({
  projectId: id,
  // A tab still running the client from before titles sends none.
  title: name.nullable().default(null),
  selectedId: id.nullable(),
  revision: revisionSchedule.nullable().default(null),
  exchanges: z.array(
    z.object({
      id,
      parentId: id.nullable(),
      threadId: id,
      // CopilotKit's messages are stored as they come; nothing here reads inside them.
      messages: z.array(z.unknown()),
      parentStep: step,
      step,
    }),
  ),
})

const orderBody = z.object({ ids: z.array(id).max(10000) })

const pathId = (segment) => id.parse(decodeURIComponent(segment))

const WORKSPACE = /^\/api\/workspace$/
const PROJECT = /^\/api\/workspace\/projects\/([^/]+)$/
const CHAT = /^\/api\/workspace\/chats\/([^/]+)$/
// Not under chats/, so no chat id can collide with it.
const CHAT_ORDER = /^\/api\/workspace\/chat-order$/

const routes = [
  { method: "GET", pattern: WORKSPACE, handle: (store) => ({ status: 200, json: store.readJson() }) },
  { method: "PUT", pattern: PROJECT, handle: (store, segment, body) => store.putProject(pathId(segment), projectBody.parse(body)) },
  { method: "DELETE", pattern: PROJECT, handle: (store, segment) => store.deleteProject(pathId(segment)) },
  { method: "PUT", pattern: CHAT, handle: (store, segment, body) => store.putChat(pathId(segment), chatBody.parse(body)) },
  { method: "DELETE", pattern: CHAT, handle: (store, segment) => store.deleteChat(pathId(segment)) },
  { method: "PUT", pattern: CHAT_ORDER, handle: (store, _segment, body) => store.orderChats(orderBody.parse(body).ids) },
]

const failure = (status, error) => ({ status, body: { error } })

/**
 * The workspace routes as a function of the request, so tests need no HTTP server. Resolves to null for any
 * other path. A result carries its `body`, or `json` when the text is already written.
 */
export function createWorkspaceApi(store) {
  return async ({ method, pathname, body }) => {
    const known = routes.filter((route) => route.pattern.test(pathname))
    if (known.length === 0) return null
    const route = known.find((candidate) => candidate.method === method)
    if (!route) return failure(405, "Method not allowed")
    try {
      return route.handle(store, route.pattern.exec(pathname)[1], body) ?? { status: 204 }
    } catch (error) {
      if (error instanceof z.ZodError) return failure(400, z.prettifyError(error))
      if (error instanceof URIError) return failure(400, "Malformed id in the path")
      if (error instanceof UnknownProjectError) return failure(409, error.message)
      throw error
    }
  }
}
