import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import test from "node:test"
import { UnknownExchangeError, UnknownProjectError, openWorkspaceStore } from "./workspace-store.js"

const exchange = (id, parentId = null, answer = `answer ${id}`) => ({
  id,
  parentId,
  threadId: `thread-${id}`,
  messages: [
    { id: `${id}-q`, role: "user", content: `ask ${id}` },
    { id: `${id}-a`, role: "assistant", content: answer },
  ],
  parentStep: parentId && 2,
  step: 3,
})

function storeWithChat(filename = ":memory:") {
  const store = openWorkspaceStore(filename)
  store.putProject("p1", { name: "General" })
  store.putChat("c1", { projectId: "p1", title: null, selectedId: "b", exchanges: [exchange("a"), exchange("b", "a")] })
  return store
}

test("a project with a chat and two exchanges reads back in order", () => {
  const store = storeWithChat()
  assert.deepEqual(store.read(), {
    projects: [{ id: "p1", name: "General" }],
    chats: [
      { id: "c1", projectId: "p1", title: null, revision: null, exchanges: [exchange("a"), exchange("b", "a")], selectedId: "b" },
    ],
  })
})

test("the JSON text holds exactly what read returns", () => {
  const store = storeWithChat()
  store.putProject('p"2', { name: 'Quotes " and \\ and \u2028' })
  store.putChat("c2", { projectId: 'p"2', title: 'A "title"', selectedId: null, revision: { nextDate: "2026-12-12", history: [] }, exchanges: [] })
  store.putChat("c3", { projectId: "p1", title: null, selectedId: "x", exchanges: [exchange("x", null, 'a "quoted"\n\\ answer')] })
  assert.deepEqual(JSON.parse(store.readJson()), store.read())
})

test("projects and chats keep the order they were first written in", () => {
  const store = storeWithChat()
  store.putProject("p2", { name: "Physics" })
  store.putChat("c2", { projectId: "p2", title: null, selectedId: null, exchanges: [] })
  store.putProject("p1", { name: "Renamed" })
  store.putChat("c1", { projectId: "p2", title: null, selectedId: "a", exchanges: [] })
  const { projects, chats } = store.read()
  assert.deepEqual(projects, [
    { id: "p1", name: "Renamed" },
    { id: "p2", name: "Physics" },
  ])
  assert.deepEqual(
    chats.map(({ id, projectId, selectedId }) => ({ id, projectId, selectedId })),
    [
      { id: "c1", projectId: "p2", selectedId: "a" },
      { id: "c2", projectId: "p2", selectedId: null },
    ],
  )
})

test("a chat's title reads back, and a second putChat renames it or clears it", () => {
  const store = storeWithChat()
  const title = () => store.read().chats[0].title
  store.putChat("c1", { projectId: "p1", title: "Orbits", selectedId: "b", exchanges: [] })
  assert.equal(title(), "Orbits")
  store.putChat("c1", { projectId: "p1", title: "Tides", selectedId: "b", exchanges: [] })
  assert.equal(title(), "Tides")
  store.putChat("c1", { projectId: "p1", title: null, selectedId: "b", exchanges: [] })
  assert.equal(title(), null)
  assert.equal(store.read().chats[0].exchanges.length, 2)
})

test("moving a chat to another project keeps its exchanges and its place", () => {
  const store = storeWithChat()
  store.putProject("p2", { name: "Physics" })
  store.putChat("c2", { projectId: "p1", title: null, selectedId: "x", exchanges: [exchange("x")] })
  const before = store.read().chats
  store.putChat("c1", { projectId: "p2", title: null, selectedId: "b", exchanges: [] })
  assert.deepEqual(store.read().chats, [{ ...before[0], projectId: "p2" }, before[1]])
})

function storeWithChats(...ids) {
  const store = openWorkspaceStore(":memory:")
  store.putProject("p1", { name: "General" })
  for (const id of ids) store.putChat(id, { projectId: "p1", title: null, selectedId: null, exchanges: [] })
  return store
}
const chatIds = (store) => store.read().chats.map(({ id }) => id)

test("orderChats changes the order chats read back in, and repeating it changes nothing", () => {
  const store = storeWithChats("c1", "c2", "c3")
  store.orderChats(["c3", "c1", "c2"])
  assert.deepEqual(chatIds(store), ["c3", "c1", "c2"])
  store.orderChats(["c3", "c1", "c2"])
  assert.deepEqual(chatIds(store), ["c3", "c1", "c2"])
  store.orderChats(["c2", "c3", "c1"])
  assert.deepEqual(chatIds(store), ["c2", "c3", "c1"])
})

test("a chat created after orderChats reads last, and a later putChat keeps every place", () => {
  const store = storeWithChats("c1", "c2")
  store.orderChats(["c2", "c1"])
  store.putChat("c3", { projectId: "p1", title: null, selectedId: null, exchanges: [] })
  store.putChat("c4", { projectId: "p1", title: null, selectedId: null, exchanges: [] })
  store.putChat("c2", { projectId: "p1", title: "Orbits", selectedId: null, exchanges: [] })
  assert.deepEqual(chatIds(store), ["c2", "c1", "c3", "c4"])
})

test("orderChats skips ids it has no chat for", () => {
  const store = storeWithChats("c1", "c2")
  store.orderChats(["gone", "c2", "also gone", "c1"])
  assert.deepEqual(chatIds(store), ["c2", "c1"])
  store.orderChats([])
  assert.deepEqual(chatIds(store), ["c2", "c1"])
  assert.equal(store.read().projects.length, 1)
})

test("putChat with a changed exchange updates it without duplicating or reordering", () => {
  const store = storeWithChat()
  const retried = exchange("a", null, "a better answer")
  store.putChat("c1", { projectId: "p1", title: null, selectedId: "b", exchanges: [retried] })
  assert.deepEqual(store.read().chats[0].exchanges, [retried, exchange("b", "a")])
})

test("putChat with only a new exchange keeps the earlier ones", () => {
  const store = storeWithChat()
  store.putChat("c1", { projectId: "p1", title: null, selectedId: "c", exchanges: [exchange("c", "b")] })
  const [chat] = store.read().chats
  assert.deepEqual(chat.exchanges, [exchange("a"), exchange("b", "a"), exchange("c", "b")])
  assert.equal(chat.selectedId, "c")
})

test("deleting a project removes its chats and their exchanges", () => {
  const store = storeWithChat()
  store.putProject("p2", { name: "Physics" })
  store.deleteProject("p1")
  assert.deepEqual(store.read(), { projects: [{ id: "p2", name: "Physics" }], chats: [] })
  // An exchange left behind by the cascade would come back with the chat.
  store.putProject("p1", { name: "General" })
  store.putChat("c1", { projectId: "p1", title: null, selectedId: null, exchanges: [] })
  assert.deepEqual(store.read().chats[0].exchanges, [])
})

test("deleting a chat removes its exchanges and nothing else", () => {
  const store = storeWithChat()
  store.putChat("c2", { projectId: "p1", title: null, selectedId: "x", exchanges: [exchange("x")] })
  store.deleteChat("c1")
  assert.deepEqual(store.read(), {
    projects: [{ id: "p1", name: "General" }],
    chats: [{ id: "c2", projectId: "p1", title: null, revision: null, exchanges: [exchange("x")], selectedId: "x" }],
  })
})

test("deleting an unknown id does nothing", () => {
  const store = storeWithChat()
  const before = store.read()
  store.deleteProject("gone")
  store.deleteChat("gone")
  assert.deepEqual(store.read(), before)
})

test("putChat for an unknown project throws and leaves nothing behind", () => {
  const store = storeWithChat()
  const before = store.read()
  assert.throws(
    () => store.putChat("c2", { projectId: "gone", title: null, selectedId: "x", exchanges: [exchange("x")] }),
    UnknownProjectError,
  )
  assert.deepEqual(store.read(), before)
})

test("a failing exchange rolls the whole putChat back", () => {
  const store = storeWithChat()
  const before = store.read()
  const broken = { ...exchange("y"), threadId: null }
  const chat = { projectId: "p1", title: null, selectedId: "y", exchanges: [exchange("x"), broken] }
  assert.throws(() => store.putChat("c1", chat))
  assert.deepEqual(store.read(), before)
})

test("a store reopened on the same file sees the data", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workspace-store-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const filename = path.join(dir, "workspace.db")

  const first = storeWithChat(filename)
  const written = first.read()
  first.close()

  const second = openWorkspaceStore(filename)
  assert.equal(written.chats[0].exchanges.length, 2)
  assert.deepEqual(second.read(), written)
  second.close()
})

test("a database from before titles, positions, revisions and parts gains the columns and keeps its rows in order", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "workspace-store-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const filename = path.join(dir, "workspace.db")

  const old = new DatabaseSync(filename)
  old.exec(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE chats (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      selected_id TEXT
    );
    CREATE TABLE exchanges (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      parent_id TEXT,
      thread_id TEXT NOT NULL,
      messages TEXT NOT NULL
    );
    INSERT INTO projects (id, name) VALUES ('p1', 'General');
    INSERT INTO chats (id, project_id, selected_id) VALUES ('c1', 'p1', NULL);
    INSERT INTO chats (id, project_id, selected_id) VALUES ('c0', 'p1', NULL);
    INSERT INTO exchanges (id, chat_id, thread_id, messages) VALUES ('a', 'c1', 't', '[]');
  `)
  old.close()

  const revision = {
    nextDate: "2026-12-14",
    intervalDays: 3,
    ease: 2.5,
    repetitions: 1,
    lastReviewedAt: "2026-12-11",
    history: [{ date: "2026-12-11", rating: "good", intervalDays: 3 }],
  }
  const store = openWorkspaceStore(filename)
  const untouched = { id: "a", parentId: null, threadId: "t", messages: [], parentStep: null, step: null }
  assert.deepEqual(store.read().chats, [
    { id: "c1", projectId: "p1", title: null, revision: null, exchanges: [untouched], selectedId: null },
    { id: "c0", projectId: "p1", title: null, revision: null, exchanges: [], selectedId: null },
  ])
  store.putChat("c1", { projectId: "p1", title: "Orbits", revision, selectedId: null, exchanges: [] })
  store.orderChats(["c0", "c1"])
  store.close()

  const reopened = openWorkspaceStore(filename)
  assert.deepEqual(
    reopened.read().chats.map(({ id, title, revision: rev }) => ({ id, title, revision: rev })),
    [
      { id: "c0", title: null, revision: null },
      { id: "c1", title: "Orbits", revision },
    ],
  )
  reopened.close()
})

test("a chat's revision schedule can be stored, updated, and cleared without disturbing exchanges or order", () => {
  const store = storeWithChat()
  store.putChat("c2", { projectId: "p1", title: null, selectedId: null, exchanges: [] })
  store.orderChats(["c2", "c1"])

  const initial = {
    nextDate: "2026-12-12",
    intervalDays: 1,
    ease: 2.5,
    repetitions: 0,
    lastReviewedAt: null,
    history: [],
  }
  store.putChat("c1", { projectId: "p1", title: null, revision: initial, selectedId: "b", exchanges: [] })
  assert.deepEqual(store.read().chats[1].revision, initial)
  assert.equal(store.read().chats[1].exchanges.length, 2)

  const updated = {
    nextDate: "2026-12-15",
    intervalDays: 3,
    ease: 2.5,
    repetitions: 1,
    lastReviewedAt: "2026-12-12",
    history: [{ date: "2026-12-12", rating: "good", intervalDays: 3 }],
  }
  store.putChat("c1", { projectId: "p1", title: null, revision: updated, selectedId: "b", exchanges: [] })
  assert.deepEqual(store.read().chats[1].revision, updated)

  store.putChat("c1", { projectId: "p1", title: null, revision: null, selectedId: "b", exchanges: [] })
  assert.equal(store.read().chats[1].revision, null)
  assert.deepEqual(
    store.read().chats.map((each) => each.id),
    ["c2", "c1"],
  )
})

test("a video belongs to its exchange: it needs one, and goes with it for good", () => {
  const store = storeWithChat()
  assert.throws(() => store.queueVideo("gone"), UnknownExchangeError)
  store.queueVideo("a", 5)
  store.setVideo("a", { status: "playable" })
  assert.deepEqual(store.listVideos(), [{ exchangeId: "a", status: "playable", error: null, seconds: null, createdAt: 5 }])
  store.deleteProject("p1")
  store.setVideo("a", { status: "ready", seconds: 60 })
  assert.deepEqual(store.listVideos(), [])
})
