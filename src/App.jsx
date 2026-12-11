import "@copilotkit/react-core/v2/styles.css"
import { Suspense, lazy, use, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { flushSync } from "react-dom"
import { Calendar } from "lucide-react"
import { CopilotKitProvider } from "@copilotkit/react-core/v2"
import { cn } from "cn"
import { AppSidebar } from "@/components/app-sidebar"
import { Composer } from "@/components/composer"
import { RevisionCalendar } from "@/components/revision-calendar"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar"
import { LessonBar } from "@/components/lesson-bar"
import { useBranchingChat } from "@/hooks/use-branching-chat"
import { useLesson } from "@/hooks/use-lesson"
import { a2uiTheme } from "@/lib/a2ui-theme"
import { learnAnythingUI } from "@/lib/genui"
import { DEFAULT_CHAT_SELECTION } from "@/lib/chat-agents"
import { ChatSelectionContext } from "@/lib/chat-agent-context"
import { MARKER_FONT, plainText, readAnswer } from "@/lib/board"
import { askedStep } from "@/lib/lesson"
import { textOf } from "@/lib/outline"
import { createRevisionSchedule, localDateKey, revisionStatus } from "@/lib/revision"
import { activeChat, hydrateWorkspace, workspaceReducer } from "@/lib/workspace-state"
import { createSaver, loadWorkspace, sendChange } from "@/lib/workspace-sync"

// Started with the module, so the request is already under way when React first renders.
const loading = loadWorkspace().then(
  (saved) => ({ saved }),
  (error) => ({ error }),
)

// Fetched ahead, so the first question isn't written in a fallback font.
document.fonts.load(MARKER_FONT)

// React Flow, dagre and the drawing code load only once there is something to show on the board.
const Whiteboard = lazy(() => import("@/components/whiteboard"))
const BranchColumn = lazy(() => import("@/components/branch-column").then((module) => ({ default: module.BranchColumn })))

const STARTER_SUGGESTIONS = [
  "How do black holes form?",
  "Explain compound interest",
  "Why did the Roman Empire fall?",
  "Quiz me on the solar system",
]

const BOARD_QUERY = "(min-width: 768px) and (pointer: fine)"

function useMediaQuery(query) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

function withViewTransition(update) {
  if (!document.startViewTransition) return update()
  document.startViewTransition(() => flushSync(update))
}

/** What the next question is about, for the hint above the question box. */
function askingAbout(exchange, step, isRunning) {
  if (step === null) return textOf(exchange.messages[0]?.content)
  return `part ${step}: ${plainText(readAnswer(exchange, isRunning).chunks[step - 1]?.text ?? "")}`
}

function useToday() {
  const [today, setToday] = useState(() => localDateKey())
  useEffect(() => {
    const refresh = () => {
      const next = localDateKey()
      setToday((prev) => (prev === next ? prev : next))
    }
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
    const timer = setTimeout(refresh, Math.max(1000, nextMidnight.getTime() - now.getTime()))
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh()
    }
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [today])
  return today
}

function LearnAnythingWorkspace({ saved }) {
  const chat = useBranchingChat()
  const { state, isRunning, send, stop, retry } = chat
  const wide = useMediaQuery(BOARD_QUERY)
  const sidebar = useSidebar()
  const today = useToday()
  const [view, setView] = useState("chat")
  const [calendarDate, setCalendarDate] = useState(null)
  const lesson = useLesson(chat, { enabled: view === "chat" })
  // The hook owns the active chat's live tree; `stored` owns the rest. The workspace is the two put together.
  const [stored, setStored] = useState(() => hydrateWorkspace(saved))
  const [save] = useState(() => createSaver(saved, sendChange))
  const defaultRevision = useMemo(() => createRevisionSchedule(today), [today])
  const workspace = useMemo(
    () => workspaceReducer(stored, { type: "save", exchanges: state.exchanges, selectedId: state.selectedId, defaultRevision }),
    [stored, state.exchanges, state.selectedId, defaultRevision],
  )
  const dueCount = useMemo(
    () =>
      workspace.chats.reduce((count, entry) => {
        if (entry.exchanges.length === 0) return count
        const status = revisionStatus(entry.revision, today)
        return status === "overdue" || status === "due" ? count + 1 : count
      }, 0),
    [workspace.chats, today],
  )
  const selected = state.exchanges.find((exchange) => exchange.id === state.selectedId)
  const empty = state.exchanges.length === 0
  const asked = lesson.view ? askedStep(lesson.view) : null
  const submit = (text) => (empty ? withViewTransition(() => send(text)) : send(text, asked))

  // A streaming answer replaces its exchange on every token; waiting for the run to end writes it once.
  useEffect(() => {
    if (!isRunning) save(workspace)
  }, [save, workspace, isRunning])

  function dispatchWorkspace(action) {
    const next = workspaceReducer(workspace, action)
    const apply = () => {
      setStored(next)
      if (action.type === "newChat" || action.type === "openChat") setView("chat")
      if (next.activeChatId === workspace.activeChatId) return
      chat.open(activeChat(next))
      // A reopened chat shows the part it was left on, not its newest answer.
      lesson.show()
    }
    // The composer travels whenever the screen flips between the start screen and a conversation.
    if ((activeChat(next).exchanges.length === 0) === empty) apply()
    else withViewTransition(apply)
  }

  function openCalendar(date = null) {
    setCalendarDate(date ?? today)
    setView("calendar")
  }

  function openChatView(chatId) {
    if (chatId !== workspace.activeChatId) {
      dispatchWorkspace({ type: "openChat", id: chatId })
      return
    }
    if (view !== "chat") {
      setView("chat")
      lesson.show()
      return
    }
    const current = activeChat(workspace)
    if (current.exchanges.length > 0) {
      chat.select(current.exchanges[0].id)
      lesson.show()
    }
  }

  const startOver = () =>
    dispatchWorkspace({ type: "newChat", id: crypto.randomUUID(), projectId: activeChat(workspace).projectId })

  return (
    <>
      <AppSidebar
        workspace={workspace}
        isRunning={isRunning}
        view={view}
        dueCount={dueCount}
        today={today}
        onOpenCalendar={openCalendar}
        onOpenChat={openChatView}
        dispatch={dispatchWorkspace}
        onSelectExchange={(id) => {
          setView("chat")
          chat.select(id)
          lesson.show()
        }}
      />
      <SidebarInset className="min-w-0">
        {(sidebar.isMobile || !sidebar.open) && (
          <header className="flex h-14 w-full shrink-0 items-center justify-between border-b px-4">
            <div className="flex items-center gap-2">
              <SidebarTrigger />
              <h1 className="font-medium">Learn Anything</h1>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant={view === "calendar" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => (view === "calendar" ? setView("chat") : openCalendar())}
              >
                <Calendar aria-hidden="true" />
                <span>Calendar</span>
                {dueCount > 0 && <Badge variant="secondary">{dueCount}</Badge>}
              </Button>
              <Button variant="ghost" size="sm" onClick={startOver}>
                New chat
              </Button>
            </div>
          </header>
        )}

        {view === "calendar" ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <RevisionCalendar
              workspace={workspace}
              today={today}
              initialDate={calendarDate}
              onOpenChat={openChatView}
              onStartNewChat={startOver}
              dispatch={dispatchWorkspace}
            />
          </div>
        ) : (
          <div className="relative flex min-h-0 flex-1 flex-col">
          {!empty && (
            <Suspense fallback={<div className="flex-1" />}>
              {wide ? (
                <Whiteboard key={workspace.activeChatId} chat={chat} lesson={lesson} />
              ) : (
                <BranchColumn key={workspace.activeChatId} chat={chat} lesson={lesson} />
              )}
            </Suspense>
          )}

          <div
            data-slot="board-dock"
            className={cn(
              "pointer-events-none z-20 flex flex-col gap-2",
              empty ? "m-auto w-full pb-[14dvh]" : "absolute inset-x-0 bottom-0",
            )}
          >
            {empty && (
              <h2 className="px-4 pb-5 text-center text-3xl font-medium tracking-tight text-balance sm:text-4xl">
                What do you want to learn?
              </h2>
            )}
            {state.status.type === "error" && (
              <div className="mx-auto w-full max-w-3xl px-4">
                <Alert variant="destructive" className="pointer-events-auto">
                  <AlertDescription>{state.status.message}</AlertDescription>
                  <AlertAction>
                    <Button size="sm" variant="outline" onClick={retry}>
                      Retry
                    </Button>
                  </AlertAction>
                </Alert>
              </div>
            )}
            {!empty && <LessonBar lesson={lesson} />}
            <Composer
              onSubmitMessage={submit}
              onStop={stop}
              isRunning={isRunning}
              docked={!empty}
              autoFocus={wide}
              replyingTo={selected ? askingAbout(selected, asked, isRunning) : undefined}
              onShowReplyContext={wide ? lesson.show : undefined}
            />
            {empty && (
              <div className="pointer-events-auto mx-auto flex max-w-3xl flex-wrap justify-center gap-2 px-4 pt-3">
                {STARTER_SUGGESTIONS.map((suggestion) => (
                  <Button
                    key={suggestion}
                    variant="outline"
                    className="h-9 rounded-full px-3.5 font-normal text-muted-foreground hover:text-foreground"
                    onClick={() => submit(suggestion)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
        )}
      </SidebarInset>
    </>
  )
}

function SavedWorkspace() {
  const { saved, error } = use(loading)
  if (error) {
    return (
      <div className="m-auto p-4">
        <Alert variant="destructive">
          <AlertDescription>Couldn't load your saved chats.</AlertDescription>
          <AlertAction>
            <Button size="sm" variant="outline" onClick={() => location.reload()}>
              Try again
            </Button>
          </AlertAction>
        </Alert>
      </div>
    )
  }
  return <LearnAnythingWorkspace saved={saved} />
}

export default function App() {
  // Sent with every run as forwarded props; the server resolves it again before trusting it.
  const [selection, setSelection] = useState(DEFAULT_CHAT_SELECTION)
  const selectionContext = useMemo(() => ({ selection, setSelection }), [selection])
  return (
    <CopilotKitProvider
      runtimeUrl="/api/copilotkit"
      generativeUI={{ ui: learnAnythingUI, theme: a2uiTheme }}
      properties={selection}
    >
      <ChatSelectionContext.Provider value={selectionContext}>
        <SidebarProvider className="h-dvh overflow-hidden">
          <Suspense fallback={null}>
            <SavedWorkspace />
          </Suspense>
        </SidebarProvider>
      </ChatSelectionContext.Provider>
    </CopilotKitProvider>
  )
}
