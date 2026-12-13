/**
 * @typedef {import('./workspace-state.js').Workspace} Workspace
 * @typedef {{ method: 'PUT' | 'DELETE', path: string, body?: object }} Change
 */

const projectPath = (id) => `/api/workspace/projects/${encodeURIComponent(id)}`
const chatPath = (id) => `/api/workspace/chats/${encodeURIComponent(id)}`

// An empty chat is only the blank page the learner is looking at, so the server never hears of it.
const isPersisted = (chat) => chat.exchanges.length > 0
const persistedIds = (chats) => chats.filter(isPersisted).map((chat) => chat.id)

/**
 * The requests that turn the saved workspace `prev` into `next`. The reducers never mutate, so an
 * object that is still the same object is unchanged and costs nothing.
 * @param {Pick<Workspace, 'projects' | 'chats'>} prev
 * @param {Pick<Workspace, 'projects' | 'chats'>} next
 * @returns {Change[]}
 */
export function workspaceChanges(prev, next) {
  const prevProjects = new Map(prev.projects.map((project) => [project.id, project]))
  const prevChats = new Map(prev.chats.map((chat) => [chat.id, chat]))
  const nextProjectIds = new Set(next.projects.map((project) => project.id))
  const nextChatIds = new Set(next.chats.map((chat) => chat.id))

  // Without an order request the server keeps the chats it had in the order it had them and puts new
  // ones after them, in the order their PUTs arrive.
  const ids = persistedIds(next.chats)
  const had = persistedIds(prev.chats)
  const [kept, known] = [new Set(ids), new Set(had)]
  const implied = [...had.filter((id) => kept.has(id)), ...ids.filter((id) => !known.has(id))]
  const reordered = implied.some((id, index) => id !== ids[index])

  // Project PUTs go first: a chat's project has to exist before the chat does.
  return [
    ...next.projects
      .filter((project) => prevProjects.get(project.id) !== project)
      .map(({ id, name }) => ({ method: 'PUT', path: projectPath(id), body: { name } })),
    ...next.chats
      .filter((chat) => isPersisted(chat) && prevChats.get(chat.id) !== chat)
      .map(({ id, projectId, title, selectedId, revision = null, exchanges }) => {
        const sent = new Set(prevChats.get(id)?.exchanges)
        const body = { projectId, title, selectedId, revision, exchanges: exchanges.filter((exchange) => !sent.has(exchange)) }
        return { method: 'PUT', path: chatPath(id), body }
      }),
    ...(reordered ? [{ method: 'PUT', path: '/api/workspace/chat-order', body: { ids } }] : []),
    ...prev.chats
      .filter((chat) => isPersisted(chat) && !nextChatIds.has(chat.id))
      .map(({ id }) => ({ method: 'DELETE', path: chatPath(id) })),
    ...prev.projects
      .filter((project) => !nextProjectIds.has(project.id))
      .map(({ id }) => ({ method: 'DELETE', path: projectPath(id) })),
  ]
}

/**
 * `saved` is the workspace the server is known to hold. One save runs at a time; calls made
 * meanwhile only move the target, so a burst of changes becomes one catch-up pass. Every call returns
 * a promise that settles once the newest workspace is saved, or saving it failed. Without an argument
 * it saves the newest workspace it was given, which does nothing unless the last try failed.
 * @param {Pick<Workspace, 'projects' | 'chats'>} saved
 * @param {(change: Change) => Promise<void>} send
 */
export function createSaver(saved, send) {
  let target = saved
  let saving = false
  let pass
  async function run() {
    saving = true
    try {
      while (saved !== target) {
        const goal = target
        for (const change of workspaceChanges(saved, goal)) await send(change)
        saved = goal
      }
    } catch (error) {
      // `saved` did not move, so the next call sends the whole difference again; every request is idempotent.
      console.error('Saving the workspace failed.', error)
    } finally {
      saving = false
    }
  }
  return function save(workspace = target) {
    target = workspace
    // A pass with nothing to send is over before run() returns, so `saving` is its own flag, not `pass`.
    if (!saving) pass = run()
    return pass
  }
}

export async function loadWorkspace() {
  const response = await fetch('/api/workspace')
  if (!response.ok) throw new Error(`Loading the workspace failed with ${response.status}`)
  return response.json()
}

/** @param {Change} change */
export async function sendChange({ method, path, body }) {
  const response = await fetch(path, {
    method,
    headers: body && { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${method} ${path} failed with ${response.status}`)
}
