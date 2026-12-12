// Fills a database with a large, repeatable workspace for the benchmark.
//   node bench/seed.js <db-path> [chats=1000] [big-chat-exchanges=300]
import fs from "node:fs"
import path from "node:path"
import url from "node:url"

// BENCH_STORE points at another copy of the app's store, so an older copy seeds its own schema.
const { openWorkspaceStore } = await import(
  url.pathToFileURL(path.resolve(process.env.BENCH_STORE || "server/workspace-store.js")).href
)

const [dbPath, chatCount = "1000", bigCount = "300"] = process.argv.slice(2)
if (!dbPath) throw new Error("Usage: node bench/seed.js <db-path> [chats] [big-chat-exchanges]")

// mulberry32: the same workspace on every run, so two runs of the benchmark compare.
let seed = 20261212
function random() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (min, max) => min + Math.floor(random() * (max - min + 1))
const pick = (list) => list[int(0, list.length - 1)]
const uuid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => (c === "x" ? int(0, 15) : int(8, 11)).toString(16))

const TOPICS = [
  "hash tables", "binary search", "photosynthesis", "the Krebs cycle", "TCP handshakes", "compound interest",
  "recursion", "plate tectonics", "supply and demand", "eigenvectors", "the French Revolution", "DNS lookups",
  "neural networks", "black holes", "garbage collection", "the immune system", "Bayes' theorem", "B-trees",
  "ocean currents", "public key cryptography", "the Doppler effect", "merge sort", "inflation", "CRISPR",
]
const OPENERS = ["Explain", "Teach me about", "How do", "Why do we need", "What is the idea behind", "Quiz me on"]
const FOLLOW_UPS = [
  "Why is that step fast?", "Can you show a worked example?", "What goes wrong at scale?", "How does this compare to the alternative?",
  "Where is this used in practice?", "What makes a good choice here?", "Can you quiz me on this part?", "What happens in the worst case?",
]

const part = (topic, n) => `Part ${n} of ${topic}: a [key idea]{blue} leads to a [result]{green}. The cost grows like $$O(\\log n)$$, which stays small.

\`\`\`draw flow ${topic.replace(/\W+/g, "-")}-${n}
in: Input ${n} {blue}
fn: The ${topic} step {red}
out: Output ${n}
in -> fn: goes in
fn -> out: comes out {green}
\`\`\``

function answer(topic) {
  const parts = Array.from({ length: int(4, 8) }, (_, i) => part(topic, i + 1))
  const table = `\n\n\`\`\`draw compare slots\nSlot | Key | Value\n0 | empty | empty\n1 | Mia | 555-0199\n3 | Sam | 555-0142\n\`\`\``
  parts[0] += table
  return `${parts.join("\n\n---\n\n")}\n\n\`\`\`next\nWhat makes ${topic} hard?\nHow do I use ${topic} in practice?\nCan you quiz me on ${topic}?\n\`\`\``
}

function exchanges(topic, count, { revealed = false } = {}) {
  const list = []
  for (let i = 0; i < count; i++) {
    // Mostly a straight line of follow-ups, with a branch now and then.
    const parent = i === 0 ? null : random() < 0.75 ? list[i - 1] : pick(list)
    const question = i === 0 ? `${pick(OPENERS)} ${topic}` : `${pick(FOLLOW_UPS)} (${topic}, ${i})`
    const reply = answer(topic)
    const total = reply.split("\n---\n").length
    list.push({
      id: uuid(),
      parentId: parent?.id ?? null,
      threadId: uuid(),
      messages: [
        { id: uuid(), role: "user", content: question },
        { id: uuid(), role: "assistant", content: reply },
      ],
      parentStep: parent && random() < 0.4 ? int(1, 4) : null,
      step: revealed || random() < 0.7 ? total + 1 : int(1, total),
    })
  }
  return list
}

const pad = (n) => String(n).padStart(2, "0")
const dateKey = (offsetDays) => {
  const date = new Date(Date.now() + offsetDays * 86_400_000)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function revision() {
  if (random() < 0.15) return null
  const reviews = int(0, 12)
  const history = Array.from({ length: reviews }, (_, i) => ({
    date: dateKey(-(reviews - i) * int(2, 9)),
    rating: pick(["again", "hard", "good", "easy"]),
    intervalDays: int(1, 30),
  }))
  return {
    nextDate: dateKey(int(-10, 60)),
    intervalDays: int(1, 30),
    ease: 2.5,
    repetitions: reviews,
    lastReviewedAt: history.at(-1)?.date ?? null,
    history,
  }
}

for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbPath + suffix, { force: true })
const store = openWorkspaceStore(dbPath)
const projects = ["General", "Computer science", "Biology", "Physics", "Economics", "History", "Maths", "Networking"].map(
  (name, index) => ({ id: index === 0 ? "general" : uuid(), name }),
)
for (const { id, name } of projects) store.putProject(id, { name })

let total = 0
function addChat(projectId, topic, count, title = null) {
  // A named chat is one the benchmark walks through, so every part of it is already on the board.
  const list = exchanges(topic, count, { revealed: title !== null })
  total += list.length
  store.putChat(uuid(), { projectId, title, selectedId: list.at(-1).id, revision: revision(), exchanges: list })
}

// First in the list, so the benchmark finds it by name.
addChat("general", "hash tables", Number(bigCount), "Bench: big chat")
for (let i = 1; i < Number(chatCount); i++) addChat(pick(projects).id, pick(TOPICS), int(3, 22))
store.close()

console.log(`${chatCount} chats, ${total} exchanges, ${(fs.statSync(dbPath).size / 1e6).toFixed(1)} MB at ${dbPath}`)
