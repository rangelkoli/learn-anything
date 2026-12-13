import "@copilotkit/react-core/v2/styles.css"
import { Suspense, lazy, use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { CalendarCheck, History, ArrowRight, SquarePen, MessageCircle } from "lucide-react"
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
import { WatchButton } from "@/components/watch-button"
import { useBranchingChat } from "@/hooks/use-branching-chat"
import { useLocalPreference } from "@/hooks/use-local-preference"
import { useStableHandlers } from "@/hooks/use-stable-handlers"
import { useLesson } from "@/hooks/use-lesson"
import { useVideos } from "@/hooks/use-videos"
import { a2uiTheme } from "@/lib/a2ui-theme"
import { learnAnythingUI } from "@/lib/genui"
import { DEFAULT_CHAT_SELECTION } from "@/lib/chat-agents"
import { ChatSelectionContext } from "@/lib/chat-agent-context"
import { MARKER_FONT, plainText, readAnswer } from "@/lib/board"
import { askedStep } from "@/lib/lesson"
import { textOf, topicTitle } from "@/lib/outline"
import { buildCalendarIndex, createRevisionSchedule, localDateKey } from "@/lib/revision"
import { automaticVideo, videoParts, videoRequest } from "@/lib/video"
import { activeChat, chatLabels, hydrateWorkspace, workspaceReducer } from "@/lib/workspace-state"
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
// The player and the code that draws its scenes load with the first video that is opened.
const VideoOverlay = lazy(() => import("@/components/video-overlay"))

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

/** What the next question is about, for the hint above the question box. */
function askingAbout(exchange, step, isRunning) {
  if (step === null) return topicTitle(textOf(exchange.messages[0]?.content))
  return `Part ${step}: ${topicTitle(plainText(readAnswer(exchange, isRunning).chunks[step - 1]?.text ?? ""))}`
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
  // How the revision page was last asked for: a date opens the calendar on it, `start` goes straight to the questions.
  const [revise, setRevise] = useState(null)
  const lesson = useLesson(chat, { enabled: view === "chat" })
  const { videos, request, cancel } = useVideos()
  const [watching, setWatching] = useState(null) // the id of the answer whose video is open
  // The hook owns the active chat's live tree; `stored` owns the rest. The workspace is the two put together.
  const [stored, setStored] = useState(() => hydrateWorkspace(saved))
  const [save] = useState(() => createSaver(saved, sendChange))
  const defaultRevision = useMemo(() => createRevisionSchedule(today), [today])
  // A streaming answer replaces its exchange on every token, and only the board shows the text as it grows.
  // The workspace takes the tree when a question is added and when the run ends, so a token changes
  // nothing the sidebar, the revision page or the save depend on.
  const settled = isRunning ? state.exchanges.length : state.exchanges
  const exchanges = useMemo(() => state.exchanges, [settled]) // eslint-disable-line react-hooks/exhaustive-deps
  const workspace = useMemo(
    () => workspaceReducer(stored, { type: "save", exchanges, selectedId: state.selectedId, defaultRevision }),
    [stored, exchanges, state.selectedId, defaultRevision],
  )
  const due = useMemo(() => {
    const { overdue, dueToday } = buildCalendarIndex(workspace, today)
    return [...overdue, ...dueToday]
  }, [workspace, today])
  const dueCount = due.length
  const selected = state.exchanges.find((exchange) => exchange.id === state.selectedId)
  const empty = state.exchanges.length === 0
  const [lastChat, setLastChat] = useLocalPreference("learn.lastChatId", "")
  useEffect(() => {
    if (empty) return
    setLastChat(workspace.activeChatId)
  }, [empty, workspace.activeChatId, setLastChat])
  const labels = useMemo(() => chatLabels(workspace.chats), [workspace.chats])
  const recent = workspace.chats.find((entry) => entry.id === lastChat && entry.exchanges.length)
    ?? workspace.chats.findLast((entry) => entry.exchanges.length)
  const asked = lesson.view ? askedStep(lesson.view) : null
  const submit = (text) => (empty ? send(text) : send(text, asked))

  // Waiting for the run to end writes the answer once.
  useEffect(() => {
    if (!isRunning) save(workspace)
  }, [save, workspace, isRunning])

  // The server makes a video only of an answer it holds, so this waits for the save above.
  async function requestVideo(id, options) {
    const body = { ...videoRequest(workspace.chats.flatMap((entry) => entry.exchanges), id), ...options }
    await save()
    return request(id, body)
  }

  const automatic = automaticVideo(state)?.id
  const requested = useRef(null)
  useEffect(() => {
    if (!automatic || requested.current === automatic) return
    requested.current = automatic
    requestVideo(automatic, { auto: true })
  }, [automatic]) // eslint-disable-line react-hooks/exhaustive-deps

  function dispatchWorkspace(action) {
    const next = workspaceReducer(workspace, action)
    setStored(next)
    if (action.type === "newChat" || action.type === "openChat") setView("chat")
    if (next.activeChatId === workspace.activeChatId) return
    chat.open(activeChat(next))
    lesson.show()
  }

  function openCalendar(date = null, start = false) {
    setRevise({ date, start })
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

  function selectExchange(id) {
    setView("chat")
    chat.select(id)
    lesson.show()
  }

  // The sidebar and the revision page are memoized: with these they render only when what they show changes.
  const stable = useStableHandlers({ dispatchWorkspace, openCalendar, openChatView, selectExchange, startOver })

  return (
    <>
      <AppSidebar
        workspace={workspace}
        labels={labels}
        isRunning={isRunning}
        view={view}
        dueCount={dueCount}
        today={today}
        onOpenCalendar={stable.openCalendar}
        onOpenChat={stable.openChatView}
        dispatch={stable.dispatchWorkspace}
        onSelectExchange={stable.selectExchange}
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
                {view === "calendar" ? <MessageCircle /> : <CalendarCheck />}
                <span className="max-md:sr-only">{view === "calendar" ? "Back to chat" : "Revise"}</span>
                {dueCount > 0 && <Badge variant="secondary">{dueCount}</Badge>}
              </Button>
              <Button variant="ghost" size="sm" onClick={startOver}>
                <SquarePen /><span className="max-md:sr-only">New chat</span>
              </Button>
            </div>
          </header>
        )}

        {view === "calendar" ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <RevisionCalendar
              workspace={workspace}
              today={today}
              request={revise}
              videos={videos}
              onWatch={setWatching}
              onOpenChat={stable.openChatView}
              onStartNewChat={stable.startOver}
              dispatch={stable.dispatchWorkspace}
            />
          </div>
        ) : (
          <div className={cn("relative flex min-h-0 flex-1 flex-col", empty && "overflow-y-auto")}>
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
              empty ? "m-auto w-full py-8" : wide ? "absolute inset-x-0 bottom-0" : "shrink-0",
            )}
          >
            {empty && (
              <h2 className="mx-auto w-full max-w-3xl px-[38px] pb-5 text-3xl leading-[1.08] font-semibold tracking-[-0.045em] text-balance sm:text-[2.5rem]">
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
            {!empty && (
              <LessonBar
                lesson={lesson}
                watch={
                  selected &&
                  !lesson.view.running &&
                  videoParts(selected).length > 0 && (
                    <WatchButton
                      key={selected.id}
                      video={videos.get(selected.id)}
                      onRequest={() => requestVideo(selected.id)}
                      onCancel={() => cancel(selected.id)}
                      onWatch={() => setWatching(selected.id)}
                    />
                  )
                }
              />
            )}
            <Composer
              onSubmitMessage={submit}
              onStop={stop}
              isRunning={isRunning}
              docked={!empty}
              autoFocus={wide}
              replyingTo={selected ? askingAbout(selected, asked, isRunning) : undefined}
              onShowReplyContext={wide ? lesson.show : undefined}
            />
            {empty && dueCount > 0 && (
              <div className="pointer-events-auto mx-auto mt-4 w-full max-w-3xl px-4">
                <div className="flex items-center gap-4 rounded-xl border bg-card px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {dueCount === 1 ? "1 topic" : `${dueCount} topics`} to revise today
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {due.slice(0, 3).map((item) => item.title).join(", ")}
                      {dueCount > 3 && ` and ${dueCount - 3} more`}
                    </p>
                  </div>
                  <Button onClick={() => openCalendar(null, true)}>Start revision</Button>
                </div>
              </div>
            )}
            {empty && recent && (
              <button
                type="button"
                className="pointer-events-auto mx-auto mt-4 flex max-w-[90%] items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onClick={() => openChatView(recent.id)}
              >
                <History className="size-4 shrink-0" />
                <span className="shrink-0">Continue</span>
                <span className="truncate font-medium text-foreground">{labels.get(recent.id)}</span>
                <ArrowRight className="size-4 shrink-0" />
              </button>
            )}
          </div>
        </div>
        )}
      </SidebarInset>
      {watching && (
        <Suspense fallback={null}>
          <VideoOverlay
            exchange={workspace.chats.flatMap((entry) => entry.exchanges).find(({ id }) => id === watching)}
            video={videos.get(watching)}
            // Revision shows videos and never starts one.
            onRequest={view === "chat" ? () => requestVideo(watching) : undefined}
            onCancel={() => cancel(watching)}
            onClose={() => setWatching(null)}
          />
        </Suspense>
      )}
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
      enableInspector={import.meta.env.DEV && import.meta.env.VITE_INSPECTOR === "true"}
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
