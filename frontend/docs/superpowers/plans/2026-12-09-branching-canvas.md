# Branching Canvas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

This plan replaces the earlier one of the same name, which was written for the pre-CopilotKit chat.

**Goal:** Replace `<CopilotChat>` with a React Flow canvas that shows the conversation as a tree of question-and-answer cards, each branch sending only its own path to the agent.

**Architecture:** A pure reducer holds a tree of exchanges, each owning its CopilotKit messages and the fresh thread id its run used. A hook loads a branch into the shared CopilotKit agent (`setMessages` + new `threadId`) before every run, from the input bar or from a pointer/focus inside a card, and collects streamed messages into the running exchange. Cards render their messages with `CopilotChatMessageView` inside a `CopilotChatConfigurationProvider` keyed to the exchange's thread; a pure dagre function lays them out.

**Tech Stack:** React 19, Vite 8, Tailwind 4, `@copilotkit/react-core` 1.85 (v2 entry), `@xyflow/react`, `@dagrejs/dagre`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-branching-canvas-design.md`

## Global Constraints

- New dependencies: `@xyflow/react` and `@dagrejs/dagre`. Nothing else.
- No server changes.
- Only CopilotKit's exported v2 API (`@copilotkit/react-core/v2`). No imports from its internal chunks.
- `App.jsx` must not import `@xyflow/react` or dagre; the canvas loads with `React.lazy`.
- Canvas media query: `(min-width: 768px) and (pointer: fine)`. Otherwise the column.
- Cards about 560px wide, as tall as their content, never scroll inside. No dragging. No `onlyRenderVisibleElements`.
- One run at a time. Never call `agent.setMessages` while `agent.isRunning`.
- Running node: prefix commands with `export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"`.
- Not a git repo: skip commit steps.

## Review Focus

1. **A button pressed in a card that isn't selected.** The new card's parent is that card and it becomes selected. Test in Task 1 (`send` with explicit `parentId`), browser check in Task 3.
2. **A button pressed while another answer streams.** Surfaces outside the running card are `inert`; no dead click. Browser check in Task 4.
3. **Retry after a failure deep in a branch.** Re-runs from the same parent in the same card, no duplicate card. Test in Task 1.
4. **A very tall card (3,000px).** Children sit below its full height, siblings don't overlap. Test in Task 2.
5. **Resizing across the breakpoint mid-answer.** Tree, selection and streaming answer survive because state lives in `App`. Browser check in Task 4.

---

### Task 1: Tree state

**Files:**
- Modify: `src/lib/chat-state.js` (whole file)
- Test: `src/lib/chat-state.test.js` (rewrite)

**Interfaces:**
- Produces:
  - `Exchange = { id: string, parentId: string | null, threadId: string, messages: Message[] }` (`Message` = CopilotKit/ag-ui message, at least `{ id, role }`)
  - `ChatState = { exchanges, selectedId: string | null, status }`, `status` ∈ `{type:'idle'} | {type:'submitted'} | {type:'streaming'} | {type:'error', message}`
  - `initialChat`
  - `chatReducer(state, action)`, actions:
    - `{ type: 'send', id, parentId?, threadId, message }`: `parentId === undefined` means `selectedId`. Adds the exchange with `messages: [message]`, selects it, status submitted.
    - `{ type: 'messages', messages }`: replaces the newest exchange's messages; status streaming once any non-user message is present.
    - `{ type: 'select', id }`, `{ type: 'finish' }`, `{ type: 'stop' }`, `{ type: 'fail', message }`, `{ type: 'reset' }`
    - `{ type: 'retry', threadId }`: newest exchange keeps only its first (user) message, takes the new `threadId`, status submitted.
  - `pathTo(exchanges, id): Exchange[]` (root first, `[]` for null)
  - `branchMessages(exchanges, id): Message[]` (path messages concatenated)
  - `messagesSince(all: Message[], before: Message[]): Message[]` (messages in `all` whose ids are not in `before`, in order)
  - `toPrompt` is removed.

- [ ] **Step 1: Rewrite the tests**

Helpers: `user = (id, text) => ({ id, role: 'user', content: text })`, `ask = (id, parentId) => ({ type: 'send', id, parentId, threadId: 't' + id, message: user('u' + id, id) })`. Tests:

- `first send makes a root and selects it`: exchanges deep-equal `[{ id:'a', parentId:null, threadId:'ta', messages:[user('ua','a')] }]`, `selectedId === 'a'`, status submitted.
- `messages replace the newest exchange and mark streaming`: after `ask('a')` then `{type:'messages', messages:[user('ua','a'), {id:'m1', role:'assistant', content:'Hi'}]}`, newest messages length 2, status streaming; a `messages` action with only the user message keeps status submitted.
- `send branches from the selected card`: `ask('a'), finish, ask('b'), finish, select 'a', ask('c')` → `c.parentId === 'a'`, `selectedId === 'c'`.
- `a button follow-up branches from its own card`: `ask('a'), finish, ask('b'), finish, ask('c', 'a')` with selected `b` → parent `'a'`, selected `'c'`.
- `stop and fail keep what arrived`: messages kept; fail status `{type:'error', message:'Lost'}`.
- `retry keeps the question, drops the partial reply, keeps the parent`: after fail on `b` (parent `a`) with an assistant message, `retry` with `threadId:'t2'` → `b.messages` is `[user('ub','b')]`, `b.threadId === 't2'`, `parentId === 'a'`, exchanges length unchanged, status submitted.
- `reset clears the tree`.
- `branchMessages follows parents and skips siblings`: tree `a → b`, `a → c`; `branchMessages(ex, 'c')` ids are `['ua', 'uc']`; `branchMessages(ex, null)` is `[]`.
- `messagesSince keeps only new messages in order`.

- [ ] **Step 2: Run, expect failures**

Run: `npm test` (from project root, PATH prefixed). Expected: chat-state tests FAIL.

- [ ] **Step 3: Implement in `src/lib/chat-state.js`**

Status on `messages`: streaming when any message's role isn't `user`, else unchanged.

- [ ] **Step 4: Run, expect pass**

Run: `npm test`. Expected: all tests pass.

---

### Task 2: Tree layout

**Files:**
- Create: `src/lib/tree-layout.js`
- Test: `src/lib/tree-layout.test.js`
- Modify: `package.json` (install `@xyflow/react`, `@dagrejs/dagre`)

**Interfaces:**
- Produces: `layoutTree(exchanges, sizes: Map<string, {width, height}>, { rankGap = 56, siblingGap = 48, defaultSize = { width: 560, height: 160 } } = {}) → Map<string, { x, y }>`, top-left positions for React Flow, top-to-bottom tree.

- [ ] **Step 1: Install** `npm install @xyflow/react @dagrejs/dagre`. Expected: both in `dependencies`, no peer warnings about React.

- [ ] **Step 2: Write tests**

- `children sit below a very tall parent`: root `a` measured `{560, 3000}`, children `b`, `c` → `b.y >= a.y + 3000 + 56` and same for `c`.
- `siblings never overlap`: `b` and `c` horizontal ranges don't intersect.
- `unmeasured cards use the default size`: empty `sizes`, two exchanges → both positioned, no throw.

- [ ] **Step 3: Run, expect failure**, **Step 4: implement** with `dagre.graphlib.Graph`, `rankdir: 'TB'`, `ranksep: rankGap`, `nodesep: siblingGap`; convert dagre's centre to top-left. **Step 5: run, expect pass.**

---

### Task 3: Branching hook, card rendering and the column view

This task is the design's "Build first" check: it wires the real agent into the simplest view and proves the three CopilotKit behaviours in the browser before the canvas exists.

**Files:**
- Create: `src/hooks/use-branching-chat.js`
- Create: `src/components/exchange-view.jsx`
- Create: `src/components/branch-column.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `useBranchingChat() → { state, isRunning, send(text), stop(), retry(), reset(), select(id), prepareFromCard(id) }`
    - `send(text)`: no-op if running; `id = crypto.randomUUID()`, `threadId = crypto.randomUUID()`; `agent.setMessages([...branchMessages(selected), userMessage])`, `agent.threadId = threadId`; dispatch `send`; `copilotkit.runAgent({ agent })`.
    - `prepareFromCard(id)`: no-op if running; `agent.setMessages(branchMessages(id))`, `agent.threadId = crypto.randomUUID()`; remember `{ parentId: id, threadId, before: branch messages }` as the armed branch.
    - Agent subscription (`agent.subscribe`): on `onRunInitialized`, if the run wasn't started by `send`/`retry`, the last user message in `agent.messages` starts a new exchange under the armed parent (dispatch `send` with that message and the armed `threadId`). On `onMessagesChanged` while running, dispatch `messages` with `[...messagesSince(agent.messages, before)]`. `onRunFinalized` → `finish`, `onRunFailed` → `fail` with the error message.
    - `stop()`: `copilotkit.stopAgent({ agent })`, dispatch `stop`.
    - `retry()`: newest exchange's branch is its parent's messages plus its own first message; load them with a fresh thread, dispatch `retry`, run.
    - `reset()`: stop if running, `agent.setMessages([])`, dispatch `reset`.
  - `ExchangeView({ exchange, isRunning, dimmed })`: `CopilotChatConfigurationProvider` (`threadId={exchange.threadId}`, `hasExplicitThreadId={false}`) around `CopilotChatMessageView` (`messages={exchange.messages}`, `isRunning`). "Thinking…" while only the user message exists and it's running. Surfaces made `inert` when `dimmed`.
  - `BranchColumn({ chat })`: the selected branch as a scrolling column of `ExchangeView`s.
- `App.jsx`: no `<CopilotChat>`. Holds `useBranchingChat()`, renders welcome + `STARTER_SUGGESTIONS` buttons when empty, the column otherwise, the existing error `Alert` with a Retry action on `status.type === 'error'`, and `Composer` with `onSubmitMessage={send}`, `onStop={stop}`, `isRunning`. "New chat" calls `reset`.

- [ ] **Step 1: Implement the hook, `ExchangeView`, `BranchColumn` and the `App` rewire.**
- [ ] **Step 2: `npm test` and `npm run build`.** Expected: pass, build succeeds.
- [ ] **Step 3: Browser check** (`npm run dev`, `http://localhost:5173`):
  1. Ask a question; the reply streams and its prose and surfaces render.
  2. A surface button sends a follow-up that appears as a new exchange and answers.
  3. Select the first card (temporary: column shows selected branch), ask something else; the new answer doesn't know the second exchange.
  If any of these fails, stop and report what happened.

---

### Task 4: The canvas

**Files:**
- Create: `src/components/conversation-canvas.jsx` (default export, lazy-loaded)
- Modify: `src/App.jsx`, `src/style.css` (React Flow CSS import if needed)

**Interfaces:**
- Consumes: `useBranchingChat` result as `chat`, `ExchangeView`, `layoutTree`.
- Produces: `ConversationCanvas({ chat })`.

Behaviour, from the spec's "The canvas":
- Custom node `card`: `ExchangeView` in a 560px card with `nopan nodrag` on the content, selected ring, click selects, `onPointerDownCapture`/`onFocusCapture` call `prepareFromCard(id)`.
- Edges parent → child, `smoothstep`.
- Layout from `layoutTree` with sizes from React Flow's measured nodes (`useNodesInitialized` / `onNodesChange` dimensions); rerun on add or height change.
- Selected card keeps its screen position across layout reruns: shift the viewport by its position delta.
- On send, `setCenter`/`setViewport` smoothly so the new card's top is in view. No follow while streaming. `Controls` with fit view.
- `panOnScroll`, `zoomOnScroll={false}`, `zoomOnPinch`, `nodesDraggable={false}`, `nodesConnectable={false}`, `colorMode` from `prefers-color-scheme`.
- While running, cards other than the running one pass `dimmed`.
- `App.jsx`: `matchMedia('(min-width: 768px) and (pointer: fine)')` chooses `<Suspense><ConversationCanvas/></Suspense>` or `BranchColumn`. "Replying to: ‹question›" chip above the composer when there are cards; clicking it focuses the canvas camera on the selected card (canvas exposes this via a `focusRequest` counter prop).

- [ ] **Step 1: Implement.**
- [ ] **Step 2: `npm test` and `npm run build`.** Expected: pass; `@xyflow` only in a lazy chunk (check `dist/assets` entry chunk doesn't contain `react-flow`).
- [ ] **Step 3: Browser check:** three-level branch with siblings; a button in a non-selected card; button presses during a stream are blocked; long answer; text selection inside a card; dark mode; narrow the window below 768px mid-answer and back.
