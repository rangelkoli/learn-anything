import { DatabaseSync } from "node:sqlite"

const SQLITE_CONSTRAINT_FOREIGNKEY = 787

export class UnknownProjectError extends Error {}
export class UnknownExchangeError extends Error {}

/**
 * @typedef {"queued" | "script" | "voice" | "playable" | "ready" | "failed"} VideoStatus
 * @typedef {{ exchangeId: string, status: VideoStatus, error: string | null, seconds: number | null, createdAt: number }} Video
 */

// Every write is an upsert that keeps its row, so rowid stays insertion order. That is the list order,
// except for chats the learner has put in order: those carry a position and come first.
const SCHEMA = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    selected_id TEXT,
    title TEXT,
    position INTEGER,
    revision TEXT
  );
  CREATE TABLE IF NOT EXISTS exchanges (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    parent_id TEXT,
    thread_id TEXT NOT NULL,
    messages TEXT NOT NULL,
    parent_step INTEGER,
    step INTEGER
  );
  CREATE INDEX IF NOT EXISTS exchanges_chat_id ON exchanges(chat_id);
  CREATE TABLE IF NOT EXISTS videos (
    exchange_id TEXT PRIMARY KEY REFERENCES exchanges(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    error TEXT,
    seconds REAL,
    created_at INTEGER NOT NULL
  );
`

// ponytail: covers databases made before a column existed, and only that. Additive columns only; switch
// to PRAGMA user_version migrations when a change is not an added column.
function ensureColumn(db, table, column, type) {
  if (db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = ?").get(table, column)) return
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
}

export function openWorkspaceStore(filename) {
  const db = new DatabaseSync(filename)
  db.exec(SCHEMA)
  ensureColumn(db, "chats", "title", "TEXT")
  ensureColumn(db, "chats", "position", "INTEGER")
  ensureColumn(db, "chats", "revision", "TEXT")
  ensureColumn(db, "exchanges", "parent_step", "INTEGER")
  ensureColumn(db, "exchanges", "step", "INTEGER")

  const selectProjects = db.prepare("SELECT id, name FROM projects ORDER BY rowid")
  // A chat never ordered by hand has no position and reads after the ordered ones, in creation order:
  // the end of the list, which is where the client puts a new chat.
  const selectChats = db.prepare(
    "SELECT id, project_id, selected_id, title, revision FROM chats ORDER BY position IS NULL, position, rowid",
  )
  const selectExchanges = db.prepare(
    "SELECT id, chat_id, parent_id, thread_id, messages, parent_step, step FROM exchanges ORDER BY rowid",
  )
  const upsertProject = db.prepare(
    "INSERT INTO projects (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name",
  )
  const upsertChat = db.prepare(
    `INSERT INTO chats (id, project_id, selected_id, title, revision) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET project_id = excluded.project_id, selected_id = excluded.selected_id,
       title = excluded.title, revision = excluded.revision`,
  )
  const upsertExchange = db.prepare(
    `INSERT INTO exchanges (id, chat_id, parent_id, thread_id, messages, parent_step, step) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET chat_id = excluded.chat_id, parent_id = excluded.parent_id,
       thread_id = excluded.thread_id, messages = excluded.messages,
       parent_step = excluded.parent_step, step = excluded.step`,
  )
  const removeProject = db.prepare("DELETE FROM projects WHERE id = ?")
  const removeChat = db.prepare("DELETE FROM chats WHERE id = ?")
  const setPosition = db.prepare("UPDATE chats SET position = ? WHERE id = ?")
  const VIDEO = "SELECT exchange_id AS exchangeId, status, error, seconds, created_at AS createdAt FROM videos"
  const selectVideos = db.prepare(`${VIDEO} ORDER BY created_at`)
  const selectVideo = db.prepare(`${VIDEO} WHERE exchange_id = ?`)
  const upsertVideo = db.prepare(
    `INSERT INTO videos (exchange_id, status, created_at) VALUES (?, 'queued', ?)
     ON CONFLICT(exchange_id) DO UPDATE SET status = 'queued', error = NULL, seconds = NULL, created_at = excluded.created_at`,
  )
  const updateVideo = db.prepare("UPDATE videos SET status = ?, error = ?, seconds = ? WHERE exchange_id = ?")
  const failVideos = db.prepare("UPDATE videos SET status = 'failed', error = ? WHERE status NOT IN ('ready', 'failed')")
  const removeVideo = db.prepare("DELETE FROM videos WHERE exchange_id = ?")

  return {
    read() {
      const exchanges = Map.groupBy(selectExchanges.all(), (row) => row.chat_id)
      return {
        projects: selectProjects.all().map(({ id, name }) => ({ id, name })),
        chats: selectChats.all().map((chat) => ({
          id: chat.id,
          projectId: chat.project_id,
          title: chat.title,
          revision: chat.revision ? JSON.parse(chat.revision) : null,
          exchanges: (exchanges.get(chat.id) ?? []).map((row) => ({
            id: row.id,
            parentId: row.parent_id,
            threadId: row.thread_id,
            messages: JSON.parse(row.messages),
            parentStep: row.parent_step,
            step: row.step,
          })),
          selectedId: chat.selected_id,
        })),
      }
    },
    /**
     * `read()` as JSON text. The messages are nearly all of it and are stored as JSON, so they go out as they
     * are, without being parsed and written again.
     * ponytail: every chat's exchanges load up front; load them per chat when the download itself gets slow.
     */
    readJson() {
      const exchanges = new Map()
      for (const row of selectExchanges.iterate()) {
        const rest = JSON.stringify({ id: row.id, parentId: row.parent_id, threadId: row.thread_id, parentStep: row.parent_step, step: row.step })
        const text = `${rest.slice(0, -1)},"messages":${row.messages}}`
        const list = exchanges.get(row.chat_id)
        if (list) list.push(text)
        else exchanges.set(row.chat_id, [text])
      }
      const chats = selectChats.all().map((chat) => {
        const rest = JSON.stringify({ id: chat.id, projectId: chat.project_id, title: chat.title, selectedId: chat.selected_id })
        return `${rest.slice(0, -1)},"revision":${chat.revision ?? "null"},"exchanges":[${(exchanges.get(chat.id) ?? []).join()}]}`
      })
      return `{"projects":${JSON.stringify(selectProjects.all())},"chats":[${chats.join()}]}`
    },
    putProject(id, { name }) {
      upsertProject.run(id, name)
    },
    deleteProject(id) {
      removeProject.run(id)
    },
    /** `exchanges` holds only the new or changed ones; the chat's other exchanges stay as they are. */
    putChat(id, { projectId, title, selectedId, revision = null, exchanges }) {
      db.exec("BEGIN")
      try {
        upsertChat.run(id, projectId, selectedId, title, revision ? JSON.stringify(revision) : null)
        for (const exchange of exchanges) {
          const { parentId, threadId, messages, parentStep = null, step = null } = exchange
          upsertExchange.run(exchange.id, id, parentId, threadId, JSON.stringify(messages), parentStep, step)
        }
        db.exec("COMMIT")
      } catch (error) {
        db.exec("ROLLBACK")
        // The chat's project is the only foreign key this transaction can break.
        if (error.errcode === SQLITE_CONSTRAINT_FOREIGNKEY) throw new UnknownProjectError(`Unknown project: ${projectId}`)
        throw error
      }
    },
    deleteChat(id) {
      removeChat.run(id)
    },
    /** Puts the chats in the order of `ids`. An id with no chat is skipped. */
    orderChats(ids) {
      db.exec("BEGIN")
      try {
        ids.forEach((id, index) => setPosition.run(index, id))
        db.exec("COMMIT")
      } catch (error) {
        db.exec("ROLLBACK")
        throw error
      }
    },
    /** @returns {Video[]} */
    listVideos() {
      return selectVideos.all().map((row) => ({ ...row }))
    },
    /** @returns {Video | null} */
    getVideo(exchangeId) {
      const row = selectVideo.get(exchangeId)
      return row ? { ...row } : null
    },
    /** Puts the exchange's video back to `queued`, adding it when there is none. */
    queueVideo(exchangeId, createdAt = Date.now()) {
      try {
        upsertVideo.run(exchangeId, createdAt)
      } catch (error) {
        if (error.errcode === SQLITE_CONSTRAINT_FOREIGNKEY) throw new UnknownExchangeError(`Unknown exchange: ${exchangeId}`)
        throw error
      }
    },
    /** Never adds a row: a video deleted with its chat while it was being made stays deleted. */
    setVideo(exchangeId, { status, error = null, seconds = null }) {
      updateVideo.run(status, error, seconds, exchangeId)
    },
    /** Marks every video that was being made as failed. */
    failUnfinishedVideos(error) {
      failVideos.run(error)
    },
    deleteVideo(exchangeId) {
      removeVideo.run(exchangeId)
    },
    close() {
      db.close()
    },
  }
}
