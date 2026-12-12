// Times the app in headless Chrome against a large seeded workspace.
//   node bench/measure.js [--root <app dir>] [--runs 3] [--out result.json] [--compare before.json] [--chats 1000] [--big 300] [--profiles <dir>]
// Each run starts from a fresh database, server and browser. The lowest number of all runs is kept for
// every metric: other work on the machine only ever makes a run slower.
// `--profiles` saves a .cpuprofile per step, to open in Chrome DevTools.
// `--root` is an app directory with a built dist/, so an older copy of the app can be measured the same way.
// The answers come from bench/fake-claude.js, so nothing here calls a model.
import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import url from "node:url"
import { parseArgs } from "node:util"

const HERE = path.dirname(url.fileURLToPath(import.meta.url))
const { values: options } = parseArgs({
  options: {
    root: { type: "string", default: path.resolve(HERE, "..") },
    out: { type: "string" },
    compare: { type: "string" },
    chats: { type: "string", default: "1000" },
    big: { type: "string", default: "300" },
    port: { type: "string", default: "8017" },
    profiles: { type: "string" },
    runs: { type: "string", default: "3" },
  },
})
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const ORIGIN = `http://127.0.0.1:${options.port}`
const BIG_CHAT = "Bench: big chat"

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]

async function connect(wsUrl) {
  const socket = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let nextId = 0
  const pending = new Map()
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    const waiter = pending.get(message.id)
    if (!waiter) return
    pending.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message))
    else waiter.resolve(message.result)
  }
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
}

const children = []
const works = []
function cleanUp() {
  for (const child of children.splice(0)) child.kill("SIGKILL")
  for (const dir of works.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
}
process.on("exit", cleanUp)

async function runOnce() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "learn-anything-bench-"))
  works.push(work)
  const dbPath = path.join(work, "bench.db")

  // The root's own store writes the database, so its schema is the one its server expects.
  execFileSync(process.execPath, [path.join(HERE, "seed.js"), dbPath, options.chats, options.big], {
    stdio: "inherit",
    env: { ...process.env, BENCH_STORE: path.join(options.root, "server", "workspace-store.js") },
  })

  const server = spawn(process.execPath, ["server/index.js", "--serve-static"], {
    cwd: options.root,
    env: { ...process.env, PORT: options.port, LEARN_ANYTHING_DB: dbPath, CLAUDE_BIN: path.join(HERE, "fake-claude.js") },
    stdio: ["ignore", "ignore", "inherit"],
  })
  children.push(server)
  for (let tries = 0; ; tries++) {
    if (await fetch(ORIGIN).then((response) => response.ok, () => false)) break
    if (tries > 300) throw new Error("The server did not start.")
    await sleep(100)
  }

  const profile = path.join(work, "chrome")
  const chrome = spawn(
    CHROME,
    ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,900", "about:blank"],
    { stdio: "ignore" },
  )
  children.push(chrome)
  const portFile = path.join(profile, "DevToolsActivePort")
  while (!fs.existsSync(portFile) || fs.readFileSync(portFile, "utf8").split("\n").length < 2) await sleep(50)
  const [debugPort, browserPath] = fs.readFileSync(portFile, "utf8").split("\n")
  const send = await connect(`ws://127.0.0.1:${debugPort}${browserPath}`)
  const { targetId } = await send("Target.createTarget", { url: "about:blank" })
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
  const page = (method, params) => send(method, params, sessionId)

  await page("Performance.enable")
  if (options.profiles) {
    fs.mkdirSync(options.profiles, { recursive: true })
    await page("Profiler.enable")
  }
  await page("Page.enable")
  // No camera glide and no handwriting animation: only the work that depends on the data is timed.
  await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] })

  async function evaluate(expression) {
    const { result, exceptionDetails } = await page("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  async function waitFor(expression, timeoutMs = 120_000) {
    const deadline = Date.now() + timeoutMs
    while (!(await evaluate(`Boolean(${expression})`))) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${expression}`)
      await sleep(20)
    }
  }

  async function metrics() {
    const { metrics: list } = await page("Performance.getMetrics")
    return Object.fromEntries(list.map(({ name, value }) => [name, value]))
  }

  /** Waits until the main thread has done next to nothing for 300 ms. Resolves to when it last worked. */
  async function quiet() {
    let calm = 0
    let lastBusy = Date.now()
    let last = (await metrics()).TaskDuration
    while (calm < 3) {
      await sleep(100)
      const now = (await metrics()).TaskDuration
      if (now - last < 0.004) calm++
      else {
        calm = 0
        lastBusy = Date.now()
      }
      last = now
    }
    return lastBusy
  }

  const FRAME_WATCH = `(function tick(now) {
    window.__worstFrame = Math.max(window.__worstFrame ?? 0, now - (window.__lastFrame ?? now))
    window.__lastFrame = now
    requestAnimationFrame(tick)
  })(performance.now())`

  /** Main-thread work and wall time from `act` until the page is quiet again, and the longest gap between frames. */
  async function measure(label, act, until) {
    await quiet()
    await evaluate("window.__worstFrame = 0; window.__lastFrame = performance.now()")
    if (options.profiles) await page("Profiler.start")
    const before = await metrics()
    const start = Date.now()
    await act()
    if (until) await waitFor(until)
    const end = await quiet()
    const after = await metrics()
    if (options.profiles) {
      const { profile } = await page("Profiler.stop")
      fs.writeFileSync(path.join(options.profiles, `${label}.cpuprofile`), JSON.stringify(profile))
    }
    const ms = (name) => Math.round((after[name] - before[name]) * 1000)
    return {
      taskMs: ms("TaskDuration"),
      scriptMs: ms("ScriptDuration"),
      layoutMs: ms("LayoutDuration") + ms("RecalcStyleDuration"),
      wallMs: end - start,
      worstFrameMs: Math.round(await evaluate("window.__worstFrame")),
    }
  }

  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const clickText = (selector, text) =>
    evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.includes(${JSON.stringify(text)})).click()`)

  const KEY_CODES = { Enter: 13, ArrowLeft: 37, ArrowRight: 39, Backspace: 8 }
  async function press(key) {
    const event = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key], nativeVirtualKeyCode: KEY_CODES[key] }
    await page("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event })
    await page("Input.dispatchKeyEvent", { type: "keyUp", ...event })
  }

  const BUSY = `document.querySelector('[data-slot="composer"]')?.dataset.mode === "busy"`
  async function ask(question) {
    await evaluate(`document.querySelector('[data-slot="composer"] textarea').focus()`)
    await page("Input.insertText", { text: question })
    await press("Enter")
    await waitFor(BUSY)
  }

  const CHAT_ROWS = `document.querySelectorAll('[aria-label="Projects and chats"] a[href^="#"]').length`
  const results = {}

  const beforeLoad = await metrics()
  const loadStart = Date.now()
  await page("Page.navigate", { url: ORIGIN })
  await waitFor(`${CHAT_ROWS} > 0`)
  const listed = Date.now()
  await quiet()
  const afterLoad = await metrics()
  await page("HeapProfiler.collectGarbage")
  const settled = await metrics()
  const workspaceEntry = await evaluate(
    `(() => { const [e] = performance.getEntriesByType("resource").filter((r) => r.name.endsWith("/api/workspace")); return e && { bytes: e.decodedBodySize, ms: Math.round(e.duration) } })()`,
  )
  results.load = {
    taskMs: Math.round((afterLoad.TaskDuration - beforeLoad.TaskDuration) * 1000),
    wallMs: listed - loadStart,
    workspaceKB: Math.round((workspaceEntry?.bytes ?? 0) / 1024),
    workspaceFetchMs: workspaceEntry?.ms ?? null,
    heapMB: Math.round(settled.JSHeapUsedSize / 1e6),
    domNodes: settled.Nodes,
    chatRows: await evaluate(CHAT_ROWS),
  }
  await evaluate(FRAME_WATCH)

  const typed = []
  await evaluate(`document.querySelector('input[type="search"]').focus()`)
  for (const letter of "hash") typed.push(await measure(`search-${letter}`, () => page("Input.insertText", { text: letter })))
  results.searchKeystroke = { taskMs: median(typed.map((each) => each.taskMs)), worstFrameMs: Math.max(...typed.map((each) => each.worstFrameMs)) }
  for (const _ of "hash") await press("Backspace")

  results.streamNewChat = await measure("streamNewChat", () => ask("Explain the benchmark"), `!(${BUSY})`)

  results.openCalendar = await measure("openCalendar", () => clickText('[data-sidebar="menu-button"]', "Revise"))
  await clickText('[data-sidebar="menu-button"]', "New chat")

  results.openBigChat = await measure("openBigChat", () => click(`a[title=${JSON.stringify(BIG_CHAT)}]`), `document.querySelector(".board-answer")`)
  results.openBigChat.answersOnBoard = await evaluate(`document.querySelectorAll("[data-answer]").length`)

  const steps = []
  await evaluate("document.activeElement?.blur()")
  for (let i = 0; i < 10; i++) steps.push(await measure(`step-${i}`, () => press(i % 2 ? "ArrowRight" : "ArrowLeft")))
  results.stepThroughBigChat = { taskMs: median(steps.map((each) => each.taskMs)), worstFrameMs: Math.max(...steps.map((each) => each.worstFrameMs)) }

  results.streamBigChat = await measure("streamBigChat", () => ask("Why is that step fast?"), `!(${BUSY})`)

  await send("Browser.close").catch(() => {})
  await Promise.all(children.map((child) => new Promise((resolve) => child.once("exit", resolve).kill("SIGKILL"))))
  cleanUp()
  return results
}

let results = null
for (let run = 0; run < Number(options.runs); run++) {
  const numbers = await runOnce()
  if (!results) results = numbers
  else
    for (const [scenario, metrics] of Object.entries(numbers))
      for (const [metric, value] of Object.entries(metrics)) results[scenario][metric] = Math.min(results[scenario][metric], value)
}

const previous = options.compare ? JSON.parse(fs.readFileSync(options.compare, "utf8")) : null
const rows = Object.entries(results).flatMap(([scenario, numbers]) =>
  Object.entries(numbers).map(([metric, value]) => {
    const before = previous?.[scenario]?.[metric]
    const row = { scenario, metric, value }
    if (previous) Object.assign(row, { before, change: before ? `${(((value - before) / before) * 100).toFixed(0)}%` : "" })
    return row
  }),
)
console.table(rows)
if (options.out) fs.writeFileSync(options.out, `${JSON.stringify(results, null, 2)}\n`)
process.exit(0)
