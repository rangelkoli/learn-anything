import assert from "node:assert/strict"
import test from "node:test"
import { createWorkspaceApi } from "./workspace-api.js"
import { openWorkspaceStore } from "./workspace-store.js"

const exchange = (id, parentId = null) => ({
  id,
  parentId,
  threadId: `thread-${id}`,
  messages: [{ id: `${id}-q`, role: "user", content: `ask ${id}` }],
  parentStep: parentId && 2,
  step: 1,
})

function start() {
  const store = openWorkspaceStore(":memory:")
  const api = createWorkspaceApi(store)
  const call = (method, pathname, body) => api({ method, pathname, body })
  return { store, call }
}

async function startWithProject() {
  const started = start()
  await started.call("PUT", "/api/workspace/projects/p1", { name: "General" })
  return started
}

test("GET /api/workspace returns the stored workspace", async () => {
  const { call } = start()
  assert.deepEqual(await call("GET", "/api/workspace"), { status: 200, json: '{"projects":[],"chats":[]}' })
})

test("PUT a project stores its trimmed name", async () => {
  const { call, store } = start()
  assert.deepEqual(await call("PUT", "/api/workspace/projects/p1", { name: "  General " }), { status: 204 })
  assert.deepEqual(store.read().projects, [{ id: "p1", name: "General" }])
})

test("PUT a chat stores it with its exchanges", async () => {
  const { call } = await startWithProject()
  const body = { projectId: "p1", selectedId: "b", exchanges: [exchange("a"), exchange("b", "a")] }
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", body), { status: 204 })
  assert.deepEqual(JSON.parse((await call("GET", "/api/workspace")).json).chats, [{ id: "c1", title: null, revision: null, ...body }])
})

test("PUT a chat stores its trimmed title, null, or none when the key is absent", async () => {
  const { call, store } = await startWithProject()
  const body = { projectId: "p1", selectedId: null, exchanges: [] }
  const title = () => store.read().chats[0].title
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", { ...body, title: "  Orbits " }), { status: 204 })
  assert.equal(title(), "Orbits")
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", { ...body, title: null }), { status: 204 })
  assert.equal(title(), null)
  await call("PUT", "/api/workspace/chats/c1", { ...body, title: "Tides" })
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", body), { status: 204 })
  assert.equal(title(), null)
})

test("PUT a chat stores, omits as null, and clears its revision schedule", async () => {
  const { call, store } = await startWithProject()
  const base = { projectId: "p1", selectedId: null, exchanges: [] }
  const revision = {
    nextDate: "2026-12-14",
    intervalDays: 3,
    ease: 2.5,
    repetitions: 1,
    lastReviewedAt: "2026-12-11",
    history: [{ date: "2026-12-11", rating: "good", intervalDays: 3 }],
  }
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", { ...base, revision }), { status: 204 })
  assert.deepEqual(store.read().chats[0].revision, revision)
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", { ...base, revision: null }), { status: 204 })
  assert.equal(store.read().chats[0].revision, null)
  await call("PUT", "/api/workspace/chats/c1", { ...base, revision })
  assert.deepEqual(await call("PUT", "/api/workspace/chats/c1", base), { status: 204 })
  assert.equal(store.read().chats[0].revision, null)
})

test("repeating a PUT leaves the same state", async () => {
  const { call, store } = await startWithProject()
  const body = { projectId: "p1", selectedId: "a", exchanges: [exchange("a")] }
  await call("PUT", "/api/workspace/chats/c1", body)
  const once = store.read()
  await call("PUT", "/api/workspace/projects/p1", { name: "General" })
  await call("PUT", "/api/workspace/chats/c1", body)
  assert.deepEqual(store.read(), once)
})

test("PUT the chat order reorders the chats, skips unknown ids, and can be repeated", async () => {
  const { call, store } = await startWithProject()
  const chat = { projectId: "p1", selectedId: null, exchanges: [] }
  for (const chatId of ["c1", "c2", "c3"]) await call("PUT", `/api/workspace/chats/${chatId}`, chat)
  const order = () => store.read().chats.map((each) => each.id)
  for (const ids of [["c3", "gone", "c1", "c2"], ["c3", "gone", "c1", "c2"], []]) {
    assert.deepEqual(await call("PUT", "/api/workspace/chat-order", { ids }), { status: 204 })
    assert.deepEqual(order(), ["c3", "c1", "c2"])
  }
})

test("a chat whose id is chat-order is still a chat", async () => {
  const { call, store } = await startWithProject()
  const chat = { projectId: "p1", selectedId: null, exchanges: [] }
  assert.deepEqual(await call("PUT", "/api/workspace/chats/chat-order", chat), { status: 204 })
  assert.deepEqual(store.read().chats.map((each) => each.id), ["chat-order"])
  assert.equal((await call("PUT", "/api/workspace/chat-order", chat)).status, 400)
  assert.equal(await call("PUT", "/api/workspace/chat-order/c1", { ids: [] }), null)
})

test("DELETE a chat, then its project, answers 204 even when repeated", async () => {
  const { call, store } = await startWithProject()
  await call("PUT", "/api/workspace/chats/c1", { projectId: "p1", selectedId: "a", exchanges: [exchange("a")] })
  for (const pathname of ["/api/workspace/chats/c1", "/api/workspace/chats/c1", "/api/workspace/projects/p1", "/api/workspace/projects/p1"]) {
    assert.deepEqual(await call("DELETE", pathname), { status: 204 }, pathname)
  }
  assert.deepEqual(store.read(), { projects: [], chats: [] })
})

test("an id in the path is percent-decoded", async () => {
  const { call, store } = start()
  await call("PUT", "/api/workspace/projects/a%20b", { name: "Spaced" })
  assert.deepEqual(store.read().projects, [{ id: "a b", name: "Spaced" }])
})

test("an invalid body is a 400 with an error and writes nothing", async () => {
  const { call, store } = await startWithProject()
  const chat = { projectId: "p1", selectedId: null, exchanges: [] }
  const rejected = [
    ["/api/workspace/projects/p2", undefined],
    ["/api/workspace/projects/p2", {}],
    ["/api/workspace/projects/p2", { name: "   " }],
    ["/api/workspace/projects/p2", { name: "x".repeat(201) }],
    ["/api/workspace/projects/p2", { name: 7 }],
    [`/api/workspace/projects/${"x".repeat(201)}`, { name: "Too long an id" }],
    ["/api/workspace/projects/%E0%A4%A", { name: "Malformed id" }],
    ["/api/workspace/chats/c1", { ...chat, projectId: "" }],
    ["/api/workspace/chats/c1", { ...chat, selectedId: undefined }],
    ["/api/workspace/chats/c1", { ...chat, title: "x".repeat(201) }],
    ["/api/workspace/chats/c1", { ...chat, title: "   " }],
    ["/api/workspace/chats/c1", { ...chat, title: 7 }],
    ["/api/workspace/chats/c1", { ...chat, exchanges: "none" }],
    ["/api/workspace/chats/c1", { ...chat, exchanges: [{ ...exchange("a"), threadId: undefined }] }],
    ["/api/workspace/chats/c1", { ...chat, exchanges: [{ ...exchange("a"), parentId: 3 }] }],
    ["/api/workspace/chats/c1", { ...chat, exchanges: [{ ...exchange("a"), step: 1.5 }] }],
    ["/api/workspace/chats/c1", { ...chat, exchanges: [{ ...exchange("a"), messages: "hello" }] }],
    ["/api/workspace/chats/c1", { ...chat, revision: { nextDate: "2026-02-30", intervalDays: 1, ease: 2.5, repetitions: 0 } }],
    ["/api/workspace/chats/c1", { ...chat, revision: { nextDate: "2026-12-11", intervalDays: 0, ease: 2.5, repetitions: 0 } }],
    ["/api/workspace/chats/c1", { ...chat, revision: { nextDate: "2026-12-11", intervalDays: 1, ease: 1.1, repetitions: 0 } }],
    ["/api/workspace/chats/c1", { ...chat, revision: { nextDate: "2026-12-11", intervalDays: 1, ease: 3.2, repetitions: 0 } }],
    ["/api/workspace/chats/c1", { ...chat, revision: { nextDate: "2026-12-11", intervalDays: 1, ease: 2.5, repetitions: -1 } }],
    [
      "/api/workspace/chats/c1",
      {
        ...chat,
        revision: {
          nextDate: "2026-12-11",
          intervalDays: 1,
          ease: 2.5,
          repetitions: 1,
          history: [{ date: "2026-12-10", rating: "perfect", intervalDays: 1 }],
        },
      },
    ],
    [
      "/api/workspace/chats/c1",
      {
        ...chat,
        revision: {
          nextDate: "2026-12-11",
          intervalDays: 1,
          ease: 2.5,
          repetitions: 1,
          history: Array.from({ length: 101 }, () => ({ date: "2026-12-10", rating: "good", intervalDays: 3 })),
        },
      },
    ],
    ["/api/workspace/chat-order", undefined],
    ["/api/workspace/chat-order", {}],
    ["/api/workspace/chat-order", ["c1"]],
    ["/api/workspace/chat-order", { ids: "c1" }],
    ["/api/workspace/chat-order", { ids: ["c1", 7] }],
    ["/api/workspace/chat-order", { ids: ["c1", ""] }],
    ["/api/workspace/chat-order", { ids: Array.from({ length: 10001 }, (_, index) => `c${index}`) }],
  ]
  for (const [pathname, body] of rejected) {
    const response = await call("PUT", pathname, body)
    assert.equal(response.status, 400, `${pathname} ${JSON.stringify(body)}`)
    assert.equal(typeof response.body.error, "string")
  }
  assert.deepEqual(store.read(), { projects: [{ id: "p1", name: "General" }], chats: [] })
})

test("messages are stored without being validated", async () => {
  const { call, store } = await startWithProject()
  const messages = [{ anything: ["goes", { here: 1 }] }, "even a string", null]
  const body = { projectId: "p1", selectedId: "a", exchanges: [{ ...exchange("a"), messages }] }
  assert.equal((await call("PUT", "/api/workspace/chats/c1", body)).status, 204)
  assert.deepEqual(store.read().chats[0].exchanges[0].messages, messages)
})

test("a chat in a project that does not exist is a 409 and is not stored", async () => {
  const { call, store } = await startWithProject()
  const response = await call("PUT", "/api/workspace/chats/c1", { projectId: "gone", selectedId: "a", exchanges: [exchange("a")] })
  assert.equal(response.status, 409)
  assert.match(response.body.error, /gone/)
  assert.deepEqual(store.read().chats, [])
})

test("a path outside the workspace is not handled", async () => {
  const { call } = start()
  for (const pathname of ["/api/copilotkit", "/api/copilotkit/info", "/api/workspace/settings", "/api/workspace/chats/c1/exchanges"]) {
    assert.equal(await call("GET", pathname), null, pathname)
  }
})

test("a workspace path with another method is a 405", async () => {
  const { call } = start()
  const wrong = [
    ["POST", "/api/workspace"],
    ["DELETE", "/api/workspace"],
    ["GET", "/api/workspace/projects/p1"],
    ["POST", "/api/workspace/chats/c1"],
    ["GET", "/api/workspace/chat-order"],
    ["DELETE", "/api/workspace/chat-order"],
  ]
  for (const [method, pathname] of wrong) {
    assert.equal((await call(method, pathname)).status, 405, `${method} ${pathname}`)
  }
})
