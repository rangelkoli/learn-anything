import assert from "node:assert/strict"
import test from "node:test"
import { reminderText } from "./remind.js"

const chat = (id, nextDate) => ({
  id, projectId: "p", title: `Topic ${id}`, selectedId: null,
  exchanges: [{ id: `${id}-e`, messages: [{ role: "user", content: "q" }] }],
  revision: nextDate && { nextDate, intervalDays: 1, ease: 2.5, repetitions: 0, lastReviewedAt: null, history: [] },
})
const workspace = (...chats) => ({ projects: [{ id: "p", name: "General" }], chats })

test("the reminder names what is due, oldest first, and counts the rest", () => {
  const due = workspace(chat("a", "2026-12-12"), chat("b", "2026-12-10"), chat("c", "2026-12-13"), chat("d", null))
  assert.equal(reminderText(due, "2026-12-12"), "2 topics to revise today: Topic b, Topic a")
  const many = workspace(...["a", "b", "c", "d"].map((id) => chat(id, "2026-12-12")))
  assert.equal(reminderText(many, "2026-12-12"), "4 topics to revise today: Topic a, Topic b, Topic c and 1 more")
})

test("there is no reminder when nothing is due", () => {
  assert.equal(reminderText(workspace(chat("a", "2026-12-13")), "2026-12-12"), null)
})
