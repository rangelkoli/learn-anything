// The daily reminder: a macOS notification naming the topics due for revision, sent whether or not the app is running.
//   node server/remind.js                    notify now if anything is due
//   node server/remind.js --install [HH:MM]  notify every day at that time (default 09:00)
//   node server/remind.js --uninstall
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import url from "node:url"
import { buildCalendarIndex, localDateKey } from "../src/lib/revision.js"
import { openWorkspaceStore } from "./workspace-store.js"

const FILE = url.fileURLToPath(import.meta.url)
const DB_PATH = process.env.LEARN_ANYTHING_DB || path.resolve(path.dirname(FILE), "..", "data", "learn-anything.db")
const LABEL = "com.learn-anything.remind"
const PLIST = path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`)
const LOG = path.join(os.homedir(), "Library", "Logs", "learn-anything-remind.log")

/** What the notification says, or null when nothing is due. */
export function reminderText(workspace, today) {
  const { overdue, dueToday } = buildCalendarIndex(workspace, today)
  const due = [...overdue, ...dueToday]
  if (due.length === 0) return null
  const names = due.slice(0, 3).map((item) => item.title).join(", ")
  const more = due.length > 3 ? ` and ${due.length - 3} more` : ""
  return `${due.length} ${due.length === 1 ? "topic" : "topics"} to revise today: ${names}${more}`
}

function notify() {
  if (!fs.existsSync(DB_PATH)) return console.log(`No database at ${DB_PATH}.`)
  const store = openWorkspaceStore(DB_PATH)
  const text = reminderText(store.read(), localDateKey())
  store.close()
  if (!text) return console.log("Nothing to revise today.")
  // The text goes in as an argument, so a topic title can't be read as AppleScript.
  // ponytail: clicking the notification opens Script Editor, not the app; a small notifier app would fix that.
  execFileSync("osascript", [
    "-e", "on run argv", "-e", 'display notification (item 1 of argv) with title "Learn Anything" subtitle "Open the app to start"',
    "-e", "end run", text,
  ])
  console.log(text)
}

const escapeXml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
const launchctl = (...args) => execFileSync("launchctl", args, { stdio: "ignore" })
const domain = () => `gui/${os.userInfo().uid}`

function uninstall() {
  try { launchctl("bootout", `${domain()}/${LABEL}`) } catch { /* not loaded */ }
  fs.rmSync(PLIST, { force: true })
}

function install(time = "09:00") {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!match) throw new Error(`Expected a time like 09:00, got ${time}`)
  const strings = [process.execPath, FILE].map((value) => `<string>${escapeXml(value)}</string>`).join("")
  uninstall()
  fs.mkdirSync(path.dirname(PLIST), { recursive: true })
  // launchd runs a time that passed while the Mac slept as soon as it wakes.
  fs.writeFileSync(PLIST, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>${strings}</array>
  <key>EnvironmentVariables</key><dict><key>LEARN_ANYTHING_DB</key><string>${escapeXml(DB_PATH)}</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>${Number(match[1])}</integer><key>Minute</key><integer>${Number(match[2])}</integer></dict>
  <key>StandardOutPath</key><string>${escapeXml(LOG)}</string>
  <key>StandardErrorPath</key><string>${escapeXml(LOG)}</string>
</dict></plist>
`)
  launchctl("bootstrap", domain(), PLIST)
  console.log(`Reminder set for ${time} every day. Log: ${LOG}`)
}

if (process.argv[1] === FILE) {
  const [flag, value] = process.argv.slice(2)
  if (flag === "--install") install(value)
  else if (flag === "--uninstall") { uninstall(); console.log("Reminder removed.") }
  else notify()
}
