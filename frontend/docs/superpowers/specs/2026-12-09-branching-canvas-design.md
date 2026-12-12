# Branching canvas: design

Status: built, then replaced by the whiteboard (`2026-12-11-whiteboard-design.md`).

Revised 2026-12-09 for the CopilotKit chat. The first version of this design was written for the old chat (`MessageScroller`, `/process/stream`, OpenUI). The app now renders `<CopilotChat>` with A2UI surfaces and a Claude Code / Codex backend, so the parts about how messages are stored, sent and rendered are new. The plan `docs/superpowers/plans/2026-12-09-branching-canvas.md` was written for the old chat and is out of date; a new plan replaces it.

## Intent

Learn Anything shows the conversation as one scrolling column. Learning a topic rarely goes in a straight line: an answer raises two or three things worth asking about, and a column forces you to pick one and lose the others.

This change replaces the column with an infinite canvas that shows the conversation as a tree. Each question and its answer is a card. A follow-up hangs below the card it came from, so you can branch off any answer, come back later, and branch again, and see the whole shape of what you explored.

## What you decided

- A tree of question-and-answer cards, not a whiteboard. (Confirmed again after the CopilotKit move.)
- Built with React Flow (`@xyflow/react`).
- The input bar stays at the bottom of the screen. You click a card to choose where the next question branches from.
- Cards are placed automatically in a top-to-bottom tree with dagre (`@dagrejs/dagre`). You pan and zoom. You can't drag cards.
- A card is as tall as its answer. Cards never scroll inside.
- The canvas is for desktop and tablet. Phones get a plain column (see "On phones"). Since revised: touch-only tablets get the column too (my call, see there).

Everything else here is a proposal. The ones most worth checking are under "Calls to check".

## Goals

- Branching from any earlier answer takes one click and then typing.
- An answer sees only its own branch: the cards from the root down to its parent. Sibling branches never leak into it, neither their text nor their visuals nor what you typed into them.
- The tree stays readable without tidying by hand: no overlaps, even while an answer streams in and grows.
- Everything a reply can do today still works inside a card: A2UI surfaces, `ExplorableDiagram`, buttons that send a follow-up, links, markdown, selecting text.

## Non-goals

- Dragging, resizing or manually arranging cards. This can be added later without redoing the work.
- Drawing, sticky notes, shapes or free text on the canvas.
- More than one tree on a canvas. "New chat" clears the canvas and starts a new tree.
- Saving the canvas between visits. A reload loses it, as it does with the chat today.
- Merging branches or cards with several parents. It is a tree.
- Several answers streaming at once. One run at a time, as today.
- Changing the agents, the Claude Code / Codex runners or the tutor prompt.

## What would make it a failure

- An answer that mixes in context from a branch you did not ask from.
- Not being able to tell which card your next question will branch from.
- A canvas that fights you: interactive replies that pan the canvas when you drag a slider, or text you can't select.
- The camera losing the card you just asked about.
- A button inside a reply that does nothing, or whose follow-up lands under the wrong card.
- A noticeably slower first load.

## Approaches considered

Library:

1. **React Flow.** Chosen. MIT licensed, works with React 19, and every node is an ordinary React component, so CopilotKit's message rendering goes inside a card unchanged. Pan, zoom, edges and a minimap are built in.
2. **tldraw.** A full whiteboard. Custom shapes can render React, but production use needs a license key, the bundle is heavy, and its drawing tools are a non-goal.
3. **Excalidraw, Konva.** Live React only through iframes or overlays, so interactive replies break.
4. **Plain pan and zoom (`react-zoom-pan-pinch`).** Smallest, but no edges or layout, which branching needs.

Layout:

1. **Automatic tree layout with dagre, recalculated whenever a card is added or changes height.** Chosen. Always tidy, never overlaps, and dagre handles cards of different heights.
2. **Place each card once below its parent, then let you drag.** Cards overlap as answers grow and siblings pile up.
3. **Automatic layout plus dragging that sticks.** Gets the edge cases of both.

Branching input:

1. **Keep the input bar, and choose the parent by selecting a card.** Chosen. Fewest changes, and the agent picker stays where it is.
2. **A follow-up box on every card.** Cluttered once there are many cards, and the agent picker would have to move.

Keeping branches apart inside CopilotKit (my call):

CopilotKit keeps one flat message list per agent and one surface store per thread. Every run sends the whole list, and describes every surface on the thread to the model under "Existing surfaces", including what the learner typed into them.

1. **Before every run, load the branch into the agent: its messages set to the path, and a fresh thread id.** Chosen. The path keeps the text apart, and the fresh thread keeps the surfaces apart, because the surface store is per thread. No server change. Cost: the model no longer sees values typed into surfaces on earlier cards, unless a button sent them (a button's follow-up carries its surface's values). See "Calls to check".
2. **One thread for the whole tree, and prune "Existing surfaces" on the server to the surfaces in the path.** Keeps typed values from earlier cards on the path. Needs a server change that edits CopilotKit's generated prompt section, which breaks quietly when CopilotKit changes its format.
3. **One thread per branch.** A card's surfaces belong to every branch below it, so a card would need several threads. Doesn't fit a tree.

Routing a button click to its card (my call):

1. **Load the card's branch into the agent when the pointer goes down or focus enters the card.** Chosen. A button click always starts with one of those inside its own card, and loading the branch has no effect until a run starts.
2. **Re-route in `onRunInitialized`: read the surface id CopilotKit attaches to the action, find the card that owns it, and return that card's path as the messages.** More exact, but relies on behaviour read from CopilotKit's code and not tested, and it can't change the thread id, so option 1 for surfaces would still be needed.

## How it works today (for reference)

- `src/App.jsx` wraps everything in `CopilotKitProvider` (`runtimeUrl="/api/copilotkit"`, `generativeUI={{ ui: learnAnythingUI, theme: a2uiTheme }}`) and renders `<CopilotChat>` with the custom `Composer`.
- One reply arrives as these messages in `agent.messages`: the `user` message, one `assistant` message (all the prose, plus every `render_ui` call in `toolCalls`), `tool` result messages, and one `activity` message per surface (`id: "genui:<surfaceId>"`, `activityType: "generative-ui-surface"`). The surface you see is the activity message.
- A run sends every message in `agent.messages` except activity messages. The server builds the transcript from the user and assistant messages (`server/cli-prompt.js`), summarising each `render_ui` call as `[rendered: …]`.
- A button inside a surface calls CopilotKit's `forwardEvent`, which appends a `user` message to the shared agent and runs it. It does nothing if the agent is already running. There is no supported hook to intercept it.
- Surfaces are stored per `(threadId, surfaceId)` in the browser and never removed. Each run describes all surfaces on the agent's thread to the model.

## How it works

### The tree

```
Exchange { id, parentId: string | null, threadId: string, messages: Message[] }
ChatState { exchanges: Exchange[], selectedId: string | null, status }
```

- `messages` are the CopilotKit messages that belong to that exchange: its user message and everything the run added (assistant, tool and activity messages), in order.
- `threadId` is the fresh thread the exchange's run used. Its surfaces live under it.
- `status` keeps today's shape (idle, submitted, streaming, error). One run at a time, so the exchange that is running or failed is the newest one.
- `pathTo(id)` returns the exchanges from the root down to `id`. The branch's messages are their `messages` concatenated.

The reducer in `src/lib/chat-state.js` already has this tree with `question` and `answer` strings. It changes to hold `messages`, and `toPrompt` goes away, because the server already builds the transcript.

Actions:

- **send(text)** adds an exchange whose parent is the selected card, then selects the new card. With an empty canvas the parent is null, which makes it the root.
- **Follow-ups sent by buttons inside a reply** branch from the card that holds the reply, whatever card is selected, and the new card becomes selected.
- **Selecting a card** only changes where the next question goes. It doesn't send anything.
- **stop** keeps whatever has arrived.
- **fail** keeps whatever has arrived and shows the existing error alert above the input.
- **retry** removes the failed exchange's partial reply and runs again from the same parent, in the same card.
- **reset** ("New chat") clears the canvas.

### Running a branch

One function prepares the agent for a branch: `agent.setMessages(branch messages)` and a fresh `agent.threadId`. Never call it while a run is going; CopilotKit overwrites messages set mid-run.

- **From the input bar:** prepare for the selected card's branch, add the user message, create the exchange, and call `copilotkit.runAgent({ agent })`.
- **From a button in a card:** when the mouse moves over a card or focus enters it (capture phase), if no run is going, prepare for that card's branch and remember the card as the next parent. Preparing the same card again does nothing. Between runs, the selected card is kept prepared, so its buttons work without a hover (touch). (Changed during the build: preparing on `pointerdown`, inside the press, made form inputs in the surface drop that click.) CopilotKit's `forwardEvent` then adds the user message and runs. When a run starts that the input bar didn't start, create the exchange under the remembered card.
- **While it runs:** subscribe to the agent (`agent.subscribe`, `onMessagesChanged`). The running exchange's `messages` are the agent's messages whose ids weren't in the branch before the run. `onRunFinalized` and `onRunFailed` set the status.
- **Stop and New chat:** as today (`copilotkit.stopAgent`, then clear the agent and the tree).

A fresh thread per run also means a run never collides with the previous run's thread on the server.

**Changing an earlier visual.** CopilotKit's guide lets the model update an existing surface when asked ("add X to that diagram"). With a fresh thread, the run's "Existing surfaces" list is empty, so the model is never offered an earlier card's surface to update, and CopilotKit rejects updates to surfaces it didn't list. The model draws a new surface in the new card instead, which the tutor prompt's output rules already ask for. Earlier cards never change.

**A button pressed while another answer streams.** CopilotKit ignores it silently. To avoid a dead click, while a run is going the surfaces in every card except the running one are made `inert` and dimmed slightly, with a tooltip "Wait for the current answer". Prose stays selectable. (My call.)

### The canvas

`src/components/conversation.jsx` (new) renders a React Flow canvas instead of `<CopilotChat>`. It is lazy-loaded with `React.lazy`, so React Flow and dagre stay out of the first load. `App.jsx` must not import `@xyflow/react`.

- **Card:** a custom node about 560px wide, as tall as its content. A card never scrolls inside, so scrolling always pans the canvas. It renders its exchange's `messages` with CopilotKit's exported `CopilotChatMessageView`, wrapped in a `CopilotChatConfigurationProvider` with the exchange's `threadId` so its surfaces render and their buttons work. User and assistant messages look as they do in the chat today. While waiting for the first text it shows a "Thinking…" state.
- **Edges:** a line from each card's bottom to each child's top.
- **Layout:** dagre, top to bottom, using each card's measured size from React Flow. It reruns when a card is added or a card's measured height changes, including while an answer streams in.
- **Keeping your place:** when the layout reruns, the selected card stays at the same spot on screen. The camera shifts by however far that card moved, so new branches and growing answers move the cards around it instead. (My call.)
- **Rendering:** every card stays rendered, even off screen. Half-filled forms and open diagram parts survive panning away, and their sizes stay known for the layout. Don't use `onlyRenderVisibleElements`. This is fine for trees of a few dozen cards; if large trees get slow, rendering only visible cards is the upgrade. (My call.)
- **Selected card:** a visible ring. Clicking a card selects it.
- **Camera:** when you send, the camera moves smoothly so the new card's top is in view. It doesn't follow the answer as it streams, so you can scroll away without being pulled back. A "fit view" control shows the whole tree.
- **Panning and zooming:** drag empty canvas, or scroll and swipe on a trackpad, to pan. Pinch or ctrl+scroll to zoom. Card content is marked so clicks, text selection and controls inside a reply work and don't start a pan (React Flow's `nopan`, `nodrag` and `nowheel` classes; `nowheel` only where an element must scroll on its own, such as a wide table).
- **Theme:** follows the system light or dark mode, like replies do today.

### The input bar and empty state

The `Composer` stays at the bottom, with the agent picker. Today `<CopilotChat>` feeds it `onSubmitMessage`, `onStop` and `isRunning`; the canvas page passes them itself.

When the canvas has cards, a small chip above the text area reads "Replying to: ‹question, cut to one line›". Clicking the chip moves the camera to that card.

With an empty canvas, the page shows today's welcome ("What do you want to learn?") and the four starter suggestions. `<CopilotChat>` drew these before; the page now draws them. Picking one sends it as the root question.

### On phones

The canvas shows when the screen is at least 768px wide and has a mouse or trackpad: `(min-width: 768px) and (pointer: fine)`. Touch-only screens, including tablets, get the column, because card content blocks panning and a large card can cover most of a tablet screen, leaving nothing to drag. (My call.)

Otherwise there is no canvas. The page shows the current branch as a column: the cards from the root down to the selected card, rendered with `CopilotChatMessageView` like the cards are, with the input bar below. Sending continues from the selected card, which is the last one in the column. Reply buttons still branch from their own card. Switching branches isn't possible on a phone; the tree is still there when you widen the window in the same session.

The tree and the run live above both views, so resizing across 768px mid-answer keeps the tree, the selection and the streaming answer.

## Interaction with the daily-learning design

The pending daily-learning design (`2026-12-08-daily-learning-design.md`) says you can ask follow-up questions below a lesson using "the existing chat". If both ship, those follow-ups use whichever chat exists then. This design doesn't change lessons, and whichever of the two lands second adapts to the other.

## Constraints

- React 19, Vite, Tailwind 4, shadcn components, `@copilotkit/react-core` 1.85 (v2 entry), as today.
- New dependencies: `@xyflow/react` and `@dagrejs/dagre`. Nothing else.
- No server changes.
- Only CopilotKit's exported v2 API. No imports from its internal chunks.
- Tests run with `node --test`, as `src/lib/chat-state.test.js` does now.

## Testing

- Reducer tests in `src/lib/chat-state.test.js` rewritten for exchanges that hold messages: send branches from the selected card, a button follow-up branches from its own card, stop, fail and retry behave as above.
- A test that a branch's messages hold only its path, never its siblings.
- A test that the running exchange collects only the messages added during its run.
- Checked by hand in the browser:
  - a branch three levels deep with siblings; ask in one branch about something only a sibling covered, and check the answer doesn't know it;
  - a quiz button in a card that isn't selected: the follow-up appears under that card;
  - an `ExplorableDiagram` and a form inside a card, after panning away and back;
  - a very long answer, text selection, light and dark mode;
  - the phone column below 768px, and resizing across it mid-answer.

## Left to the builder

- Exact card width, spacing between ranks and siblings, colours of edges and the selection ring.
- How layout reruns are batched while an answer streams, as long as cards never visibly overlap.
- Whether to show a minimap (only if the canvas gets crowded in practice).
- Whether to render suggestions with CopilotKit's `CopilotChatSuggestionView` or plain buttons.

## Build first

The CopilotKit parts were read from its code, not run. Before building the canvas, check in the running app, with `CopilotChatMessageView` on a plain page:

1. Messages set with `setMessages` plus a fresh `threadId` run and stream as expected.
2. A surface renders and its button works inside a `CopilotChatConfigurationProvider` with the card's `threadId`, after the agent has moved on to another thread.
3. A run started by a button after `pointerdown` in a card sends that card's branch.

If any of these fails, stop and come back with what happened. The fallback for 3 is approach 2 under "Routing a button click".

## Calls to check

- One card holds one exchange: your question with its answer below it.
- Each run gets a fresh thread, so the model doesn't see what you typed into visuals on earlier cards unless a button sent it.
- A button click is routed by loading the card's branch when you press or focus inside the card.
- The selected card stays still on screen when the layout changes.
- Every card stays rendered, even off screen.
- On phones you see only the current branch and can't switch branches.
- Touch-only tablets get the phone column, not the canvas.
- While an answer streams, visuals in other cards are paused (dimmed, not clickable).
- Asking to change an earlier visual draws a new one in the new card; earlier cards never change.
- The camera jumps to a new card when you send, but doesn't follow the answer as it streams.
- Scrolling pans the canvas, and zoom is pinch or ctrl+scroll (Figma-style), not scroll-to-zoom.
- No saving between visits, as today.
- One tree per canvas. "New chat" clears it.
