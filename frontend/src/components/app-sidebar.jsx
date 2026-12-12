import { memo, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CalendarPlus,
  ChevronRight,
  CornerDownRight,
  Folder,
  Search,
  Pin,
  PinOff,
  FolderInput,
  FolderPlus,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useLocalPreference } from '@/hooks/use-local-preference'
import { useStableHandlers } from '@/hooks/use-stable-handlers'
import { Brand } from '@/components/brand'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { shouldSubmitOnKeyDown } from '@/lib/composer-state'
import { outlineRows, textOf, topicTitle } from '@/lib/outline'
import { createRevisionSchedule, formatShortDate, revisionStatus } from '@/lib/revision'
import { cn } from '@/lib/utils'
import { activeChat, workspaceReducer } from '@/lib/workspace-state'

/** The active chat's follow-ups. The chat's own button stands for the root question. */
function Outline({ chat, onSelect }) {
  const listRef = useRef(null)
  const rows = outlineRows(chat.exchanges).slice(1)

  // Lives here, not in AppSidebar, so it also runs when a phone opens the sheet and this list mounts.
  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [chat.selectedId])

  if (rows.length === 0) return null
  return (
    <SidebarMenuSub ref={listRef}>
      {rows.map((row) => {
        const selected = row.id === chat.selectedId
        return (
          <SidebarMenuSubItem key={row.id}>
            <SidebarMenuSubButton asChild isActive={selected}>
              <button
                type="button"
                title={row.label}
                aria-current={selected ? 'true' : undefined}
                className="w-full text-xs! text-muted-foreground!"
                style={{ paddingLeft: 8 + row.depth * 14 }}
                onClick={() => onSelect(row.id)}
              >
                {row.depth > 0 && (
                  <span className="size-3.5 shrink-0">
                    {row.fork && <CornerDownRight aria-hidden className="size-3.5 text-muted-foreground" />}
                  </span>
                )}
                <span className="truncate">{topicTitle(row.label)}</span>
              </button>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        )
      })}
    </SidebarMenuSub>
  )
}

// The server rejects a longer name, and a rejected save holds back every save after it.
const NAME_MAX = 200

/** A name edited in place. Enter saves it; Escape or leaving the field gives up. */
function NameInput({ label, initial, onSubmit, onDone }) {
  // maxLength only limits typing, and a chat's first question can be longer.
  const start = initial.slice(0, NAME_MAX)
  const [draft, setDraft] = useState(start)
  return (
    <SidebarInput
      autoFocus
      placeholder={label}
      aria-label={label}
      maxLength={NAME_MAX}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={onDone}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone()
        if (shouldSubmitOnKeyDown(event)) {
          if (draft !== start) onSubmit(draft)
          onDone()
        }
      }}
    />
  )
}

const DROP_LINE = 'pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-sidebar-primary'

/** The upper half of a row drops before that chat, the lower half before the next one in its project. */
function rowTarget(event, chat, nextId) {
  const { top, height } = event.currentTarget.getBoundingClientRect()
  return { projectId: chat.projectId, beforeId: event.clientY < top + height / 2 ? chat.id : nextId }
}

/**
 * One chat in a project's list. Memoized, with plain values and the sidebar's lasting `actions` for props,
 * so a step or an opened chat renders the rows it touches and not every chat there is.
 */
const ChatRow = memo(function ChatRow({
  chat, title, today, projects, isActive, rowActive, answering, dragging, line, editing, pinned, prevId, nextId, afterNextId, actions,
}) {
  const persisted = chat.exchanges.length > 0
  const revStatus = persisted ? revisionStatus(chat.revision, today) : 'unscheduled'
  return (
    <SidebarMenuItem
      key={chat.id}
      className={dragging ? 'opacity-50' : undefined}
      onDragOver={(event) => actions.dragOver(event, rowTarget(event, chat, nextId))}
      onDrop={(event) => actions.drop(event, rowTarget(event, chat, nextId))}
    >
      {line && <span aria-hidden className={`${DROP_LINE} ${line}`} />}
      {editing ? (
        <NameInput
          label="Rename chat"
          initial={chat.title ?? textOf(chat.exchanges[0]?.messages[0]?.content)}
          onSubmit={(value) => actions.dispatch({ type: 'renameChat', id: chat.id, title: value })}
          onDone={actions.stopEditing}
        />
      ) : (
        <>
          <SidebarMenuButton
            asChild
            isActive={rowActive}
            aria-current={rowActive ? 'true' : undefined}
            title={title}
          >
            <a
              // A link, not a button: Firefox does not start a drag from a <button>.
              href={`#${chat.id}`}
              draggable={persisted}
              onClick={(event) => {
                event.preventDefault()
                actions.openChat(chat)
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', title)
                actions.setDrag({ id: chat.id, over: null })
              }}
              onDragEnd={() => actions.setDrag(null)}
            >
              <span className="flex-1 truncate">{title}</span>
              {persisted && (revStatus === 'overdue' || revStatus === 'due') && !answering && (
                <span
                  aria-label={revStatus === 'overdue' ? 'Revision overdue' : 'Revision due today'}
                  title={revStatus === 'overdue' ? 'Revision overdue' : 'Revision due today'}
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    revStatus === 'overdue' ? 'bg-[var(--marker-red)]' : 'bg-[var(--marker-blue)]',
                  )}
                />
              )}
              {answering && (
                <LoaderCircle aria-label="Answering" className="animate-spin text-muted-foreground" />
              )}
            </a>
          </SidebarMenuButton>
          {persisted && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuAction showOnHover aria-label={`Options for ${title}`}>
                  <MoreHorizontal />
                </SidebarMenuAction>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="start" onCloseAutoFocus={actions.renameAfterMenuCloses}>
                <DropdownMenuItem
                  onSelect={() => {
                    actions.renameOnMenuClose({ kind: 'chat', id: chat.id })
                  }}
                >
                  <Pencil />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => actions.togglePin(chat.id)}>
                  {pinned ? <PinOff /> : <Pin />}
                  {pinned ? 'Unpin chat' : 'Pin chat'}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={prevId === null}
                  onSelect={() => actions.placeChat(chat.id, { projectId: chat.projectId, beforeId: prevId })}
                >
                  <ArrowUp />
                  Move up
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={nextId === null}
                  onSelect={() => actions.placeChat(chat.id, { projectId: chat.projectId, beforeId: afterNextId })}
                >
                  <ArrowDown />
                  Move down
                </DropdownMenuItem>
                {projects.length > 1 && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <FolderInput />
                      Move to
                    </DropdownMenuSubTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuSubContent className="max-w-64">
                        {projects
                          .filter((other) => other.id !== chat.projectId)
                          .map((other) => (
                            <DropdownMenuItem
                              key={other.id}
                              onSelect={() => actions.placeChat(chat.id, { projectId: other.id, beforeId: null })}
                            >
                              <span className="truncate">{other.name}</span>
                            </DropdownMenuItem>
                          ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                )}
                <DropdownMenuSeparator />
                {chat.revision ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      actions.openCalendar(chat.revision.nextDate)
                    }}
                  >
                    <Calendar />
                    Revision: {formatShortDate(chat.revision.nextDate, today)}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={() =>
                      actions.dispatch({
                        type: 'setRevision',
                        id: chat.id,
                        revision: createRevisionSchedule(today),
                      })
                    }
                  >
                    <CalendarPlus />
                    Schedule revision
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => actions.deleteChat(chat)}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      )}
      {isActive && <Outline chat={chat} onSelect={actions.selectExchange} />}
    </SidebarMenuItem>
  )
})

/** Projects, their chats, and the active chat's branch outline. Memoized: every chat is a row here. */
export const AppSidebar = memo(function AppSidebar({ workspace, labels, isRunning, view, dueCount, today, onOpenCalendar, onOpenChat, dispatch, onSelectExchange }) {
  const { isMobile, setOpenMobile } = useSidebar()
  // null | { kind: 'newProject' } | { kind: 'project', id } | { kind: 'chat', id }
  const [editing, setEditing] = useState(null)
  // Radix hands focus back to a menu's trigger once the menu has closed, which would blur a rename input
  // that opened on Rename and so cancel it. Rename only notes its target here; the input opens in place
  // of that handover and takes the focus itself.
  const renameTarget = useRef(null)
  const [collapsed, setCollapsed] = useState(() => new Set())
  // null | { id, over: null | { projectId, beforeId } }: the chat being dragged and where it would land.
  const [drag, setDrag] = useState(null)
  const active = activeChat(workspace)
  const [query, setQuery] = useState('')
  const [pinIds, setPinIds] = useLocalPreference('learn.pins', [])
  const pins = new Set(pinIds)
  const chatsOf = Map.groupBy(workspace.chats, (chat) => chat.projectId)
  const search = query.trim().toLowerCase()
  const shortcuts = workspace.chats.filter((chat) => search
    ? labels.get(chat.id).toLowerCase().includes(search) || chat.exchanges.some((exchange) =>
        textOf(exchange.messages[0]?.content).toLowerCase().includes(search))
    : pins.has(chat.id))

  function togglePin(id) {
    const next = new Set(pins)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPinIds([...next])
  }

  // A drop that would change nothing gets no feedback, and the reducer is what knows which those are.
  const target =
    drag?.over && workspaceReducer(workspace, { type: 'placeChat', id: drag.id, ...drag.over }) !== workspace
      ? drag.over
      : null

  const closeSheet = () => {
    if (isMobile) setOpenMobile(false)
  }

  const stopEditing = () => setEditing(null)

  function renameAfterMenuCloses(event) {
    if (!renameTarget.current) return
    event.preventDefault()
    setEditing(renameTarget.current)
    renameTarget.current = null
  }

  function setProjectOpen(projectId, open) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (open) next.delete(projectId)
      else next.add(projectId)
      return next
    })
  }

  function newChat(projectId) {
    // A chat started in a collapsed project would otherwise land out of sight.
    setProjectOpen(projectId, true)
    dispatch({ type: 'newChat', id: crypto.randomUUID(), projectId })
    closeSheet()
  }

  function openChat(chat) {
    onOpenChat(chat.id)
    closeSheet()
  }

  function selectExchange(id) {
    onSelectExchange(id)
    closeSheet()
  }

  function placeChat(id, place) {
    // A chat placed in a collapsed project would otherwise drop out of sight.
    setProjectOpen(place.projectId, true)
    dispatch({ type: 'placeChat', id, ...place })
  }

  function dragOver(event, over) {
    if (!drag) return
    event.preventDefault()
    // A row answers for itself, so the project group around it does not also claim the drop.
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    if (drag.over?.projectId !== over.projectId || drag.over.beforeId !== over.beforeId) setDrag({ id: drag.id, over })
  }

  function drop(event, over) {
    if (!drag) return
    event.preventDefault()
    event.stopPropagation()
    placeChat(drag.id, over)
    // A chat dropped into another project is a new element, so the old one never hears dragend.
    setDrag(null)
  }

  function deleteChat(chat) {
    if (!window.confirm(`Delete "${labels.get(chat.id)}"?`)) return
    dispatch({ type: 'deleteChat', id: chat.id, chatId: crypto.randomUUID() })
  }

  function deleteProject(project, chats) {
    const count = chats.filter((chat) => chat.exchanges.length > 0).length
    const question = `Delete "${project.name}" and its ${count} ${count === 1 ? 'chat' : 'chats'}?`
    if (count > 0 && !window.confirm(question)) return
    dispatch({ type: 'deleteProject', id: project.id, chatId: crypto.randomUUID() })
  }

  const actions = useStableHandlers({
    dispatch, dragOver, drop, openChat, placeChat, togglePin, deleteChat, selectExchange, setDrag, stopEditing, renameAfterMenuCloses,
    renameOnMenuClose: (what) => {
      renameTarget.current = what
    },
    openCalendar: (date) => {
      onOpenCalendar(date)
      closeSheet()
    },
  })

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex h-10 items-center justify-between px-2">
          <h1 className="flex items-center gap-2 font-medium"><Brand className="size-6 shrink-0" />Learn Anything</h1>
          <SidebarTrigger />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton variant="outline" onClick={() => newChat(active.projectId)}>
              <Plus />
              <span>New chat</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={view === 'calendar'}
              aria-current={view === 'calendar' ? 'page' : undefined}
              onClick={() => {
                onOpenCalendar()
                closeSheet()
              }}
            >
              <Calendar />
              <span className="flex-1 truncate">Revise</span>
              {dueCount > 0 && (
                <Badge variant="secondary" className="ml-auto">
                  {dueCount}
                </Badge>
              )}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <label className="flex items-center gap-2 rounded-lg border px-2 text-muted-foreground focus-within:border-ring">
          <Search className="size-4 shrink-0" />
          <input type="search" aria-label="Search chats" placeholder="Search chats" value={query}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
            onChange={(event) => setQuery(event.target.value)} />
        </label>
      </SidebarHeader>

      <SidebarContent role="navigation" aria-label="Projects and chats">
        {(search || shortcuts.length > 0) && (
          <SidebarGroup>
            <SidebarGroupLabel>{search ? 'Search results' : 'Pinned'}</SidebarGroupLabel>
            <SidebarMenu>
              {shortcuts.map((chat) => (
                <SidebarMenuItem key={chat.id}>
                  <SidebarMenuButton isActive={view === 'chat' && active.id === chat.id}
                    onClick={() => { setQuery(''); openChat(chat) }}>
                    {!search && <Pin className="text-muted-foreground" />}
                    <span>{labels.get(chat.id)}</span>
                  </SidebarMenuButton>
                  {pins.has(chat.id) && (
                    <SidebarMenuAction aria-label={`Unpin ${labels.get(chat.id)}`} onClick={() => togglePin(chat.id)}>
                      <PinOff />
                    </SidebarMenuAction>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            {!shortcuts.length && <p className="px-2 text-sm text-muted-foreground">No matching chats</p>}
          </SidebarGroup>
        )}
        {!search && workspace.projects.map((project) => {
          const chats = chatsOf.get(project.id) ?? []
          const end = { projectId: project.id, beforeId: null }
          const endTargeted = target?.projectId === project.id && target.beforeId === null
          const open = !collapsed.has(project.id)
          return (
            <Collapsible
              key={project.id}
              open={open}
              onOpenChange={(next) => setProjectOpen(project.id, next)}
              className="group/collapsible"
            >
              <SidebarGroup
                // With no row to draw the line under, the whole group shows as the target.
                className={cn('group/project', endTargeted && (chats.length === 0 || !open) && 'bg-sidebar-accent')}
                onDragOver={(event) => dragOver(event, end)}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget)) return
                  setDrag((current) => (current?.over ? { id: current.id, over: null } : current))
                }}
                onDrop={(event) => drop(event, end)}
              >
                {editing?.kind === 'project' && editing.id === project.id ? (
                  <div className="pr-14">
                    <NameInput
                      label="Rename project"
                      initial={project.name}
                      onSubmit={(name) => dispatch({ type: 'renameProject', id: project.id, name })}
                      onDone={stopEditing}
                    />
                  </div>
                ) : (
                  <SidebarGroupLabel asChild className="gap-1 pr-14">
                    <CollapsibleTrigger>
                      <ChevronRight className="transition-transform group-data-[state=open]/collapsible:rotate-90" />
                      <Folder className="text-muted-foreground" />
                      <span className="truncate">{project.name}</span>
                    </CollapsibleTrigger>
                  </SidebarGroupLabel>
                )}
                <SidebarGroupAction aria-label={`New chat in ${project.name}`} onClick={() => newChat(project.id)}>
                  <Plus />
                </SidebarGroupAction>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarGroupAction
                      aria-label={`Options for project ${project.name}`}
                      // Hidden only where a hover can bring it back, so touch screens always show it.
                      className="right-9 group-hover/project:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:hover)]:opacity-0"
                    >
                      <MoreHorizontal />
                    </SidebarGroupAction>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="right" align="start" onCloseAutoFocus={renameAfterMenuCloses}>
                    <DropdownMenuItem
                      onSelect={() => {
                        renameTarget.current = { kind: 'project', id: project.id }
                      }}
                    >
                      <Pencil />
                      Rename
                    </DropdownMenuItem>
                    {workspace.projects.length > 1 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => deleteProject(project, chats)}>
                          <Trash2 />
                          Delete
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    {chats.length === 0 ? (
                      <p className="px-2 py-1 text-xs text-sidebar-foreground/60">No chats yet</p>
                    ) : (
                      <SidebarMenu>
                        {chats.map((chat, index) => {
                          const isActive = chat.id === active.id
                          return (
                            <ChatRow
                              key={chat.id}
                              chat={chat}
                              title={labels.get(chat.id)}
                              today={today}
                              projects={workspace.projects}
                              isActive={isActive}
                              rowActive={view === 'chat' && isActive}
                              answering={isActive && isRunning}
                              dragging={drag?.id === chat.id}
                              line={
                                target?.beforeId === chat.id
                                  ? '-top-px'
                                  : endTargeted && index === chats.length - 1
                                    ? '-bottom-px'
                                    : null
                              }
                              editing={editing?.kind === 'chat' && editing.id === chat.id}
                              pinned={pins.has(chat.id)}
                              prevId={chats[index - 1]?.id ?? null}
                              nextId={chats[index + 1]?.id ?? null}
                              afterNextId={chats[index + 2]?.id ?? null}
                              actions={actions}
                            />
                          )
                        })}
                      </SidebarMenu>
                    )}
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          )
        })}
      </SidebarContent>

      <SidebarFooter>
        {editing?.kind !== 'newProject' ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={() => setEditing({ kind: 'newProject' })}>
                <FolderPlus />
                <span>New project</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          <NameInput
            label="Project name"
            initial=""
            onSubmit={(name) => dispatch({ type: 'addProject', id: crypto.randomUUID(), name })}
            onDone={stopEditing}
          />
        )}
      </SidebarFooter>
    </Sidebar>
  )
})
