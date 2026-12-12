import { textOf, topicTitle } from './outline.js'

/**
 * @typedef {import('./chat-state.js').Exchange} Exchange
 * @typedef {import('./revision.js').RevisionSchedule} RevisionSchedule
 * @typedef {{ id: string, name: string }} Project
 * @typedef {{ id: string, projectId: string, title: string | null, revision: RevisionSchedule | null, exchanges: Exchange[], selectedId: string | null }} Chat
 * @typedef {{ projects: Project[], chats: Chat[], activeChatId: string }} Workspace
 */

const emptyChat = (id, projectId) => ({ id, projectId, title: null, revision: null, exchanges: [], selectedId: null })

/** @returns {Workspace} */
export function initialWorkspace() {
  // A fixed id: two tabs that both find the server empty then save the same project, not one each.
  const project = { id: 'general', name: 'General' }
  const chat = emptyChat(crypto.randomUUID(), project.id)
  return { projects: [project], chats: [chat], activeChatId: chat.id }
}

/**
 * The workspace for what the server holds, opened on a fresh chat. The saved projects and chats are
 * reused as they are: saving compares by identity, so a copy would be uploaded again.
 * @param {Pick<Workspace, 'projects' | 'chats'>} saved
 * @returns {Workspace}
 */
export function hydrateWorkspace({ projects, chats }) {
  if (projects.length === 0) return initialWorkspace()
  const chat = emptyChat(crypto.randomUUID(), projects[0].id)
  // A server still running older code sends chats without title or revision.
  const normalized = chats.map((saved) =>
    'title' in saved && 'revision' in saved ? saved : { title: null, revision: null, ...saved },
  )
  return { projects, chats: [...normalized, chat], activeChatId: chat.id }
}

export const activeChat = (workspace) => workspace.chats.find((chat) => chat.id === workspace.activeChatId)

/** A null `title` means the learner has not named the chat, so its first question stands in. */
export const chatTitle = (chat) => chat.title || topicTitle(textOf(chat.exchanges[0]?.messages[0]?.content)) || 'New chat'

// Only the active chat may be empty, so an empty chat is dropped the moment the learner leaves it.
const activate = (workspace, chatId) => ({
  ...workspace,
  chats: workspace.chats.filter((chat) => chat.id === chatId || chat.exchanges.length > 0),
  activeChatId: chatId,
})

const startChat = (workspace, id, projectId) =>
  activate({ ...workspace, chats: [...workspace.chats, emptyChat(id, projectId)] }, id)

/** Pure: every new id arrives on the action. */
export function workspaceReducer(workspace, action) {
  const { projects, chats, activeChatId } = workspace
  switch (action.type) {
    case 'save': {
      const active = activeChat(workspace)
      const { exchanges, selectedId, defaultRevision } = action
      if (active.exchanges === exchanges && active.selectedId === selectedId) return workspace
      const revision =
        active.revision === null && active.exchanges.length === 0 && exchanges.length > 0 && defaultRevision
          ? defaultRevision
          : active.revision
      return {
        ...workspace,
        chats: chats.map((chat) => (chat === active ? { ...chat, exchanges, selectedId, revision } : chat)),
      }
    }
    case 'addProject': {
      const name = action.name.trim()
      return name ? { ...workspace, projects: [...projects, { id: action.id, name }] } : workspace
    }
    case 'renameProject': {
      const name = action.name.trim()
      const project = projects.find(({ id }) => id === action.id)
      if (!name || !project || project.name === name) return workspace
      return { ...workspace, projects: projects.map((each) => (each === project ? { ...project, name } : each)) }
    }
    case 'deleteProject': {
      if (projects.length === 1) return workspace
      const rest = {
        ...workspace,
        projects: projects.filter((project) => project.id !== action.id),
        chats: chats.filter((chat) => chat.projectId !== action.id),
      }
      return activeChat(workspace).projectId === action.id ? startChat(rest, action.chatId, rest.projects[0].id) : rest
    }
    case 'newChat':
      return startChat(workspace, action.id, action.projectId)
    case 'openChat':
      return chats.some((chat) => chat.id === action.id) ? activate(workspace, action.id) : workspace
    case 'renameChat': {
      const title = action.title.trim() || null
      const chat = chats.find(({ id }) => id === action.id)
      if (!chat || chat.title === title) return workspace
      return { ...workspace, chats: chats.map((each) => (each === chat ? { ...chat, title } : each)) }
    }
    // A project's chats are `chats` filtered by project, in array order: placing a chat moves it in the array.
    case 'placeChat': {
      const { projectId, beforeId } = action
      const chat = chats.find(({ id }) => id === action.id)
      const before = chats.find(({ id }) => id === beforeId)
      if (!chat || before === chat || !projects.some(({ id }) => id === projectId)) return workspace
      if (beforeId !== null && before?.projectId !== projectId) return workspace
      const follower = chats.slice(chats.indexOf(chat) + 1).find((each) => each.projectId === projectId)
      if (chat.projectId === projectId && follower === before) return workspace
      const rest = chats.filter((each) => each !== chat)
      const placed = chat.projectId === projectId ? chat : { ...chat, projectId }
      return { ...workspace, chats: rest.toSpliced(before ? rest.indexOf(before) : rest.length, 0, placed) }
    }
    case 'deleteChat': {
      const rest = { ...workspace, chats: chats.filter((chat) => chat.id !== action.id) }
      return action.id === activeChatId ? startChat(rest, action.chatId, activeChat(workspace).projectId) : rest
    }
    case 'setRevision': {
      const revision = action.revision ?? null
      const chat = chats.find(({ id }) => id === action.id)
      if (!chat || chat.exchanges.length === 0 || chat.revision === revision) return workspace
      return { ...workspace, chats: chats.map((each) => (each === chat ? { ...chat, revision } : each)) }
    }
    case 'setRevisions': {
      const updates = new Map(action.entries.map(({ id, revision }) => [id, revision ?? null]))
      let changed = false
      const nextChats = chats.map((chat) => {
        if (!updates.has(chat.id) || chat.exchanges.length === 0) return chat
        const revision = updates.get(chat.id)
        if (chat.revision === revision) return chat
        changed = true
        return { ...chat, revision }
      })
      return changed ? { ...workspace, chats: nextChats } : workspace
    }
    default:
      throw new Error(`Unknown workspace action: ${action.type}`)
  }
}

export function chatLabels(chats) {
  const counts = new Map()
  return new Map(chats.map((chat) => {
    const title = chatTitle(chat)
    const count = (counts.get(title) ?? 0) + 1
    counts.set(title, count)
    return [chat.id, count > 1 && !chat.title ? `${title} · ${count}` : title]
  }))
}
