# Chat on Claude Code and Codex: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Gemini in the CopilotKit chat with the owner's local `claude` and `codex` CLIs. A picker in the composer chooses which one answers, and the A2UI visuals keep working.

**Architecture:**
- A `BuiltInAgent` in custom-factory mode spawns the chosen CLI with one prompt: the tutor prompt, the A2UI guide from `input.context`, output rules, and the transcript.
- A streaming splitter turns the CLI's stdout into AG-UI text events, and turns ```` ```render_ui ```` fences into `render_ui` tool-call events.
- CopilotKit's `GenerativeUIMiddleware` validates and renders the tool calls, exactly as it did for Gemini.

**Tech Stack:** Node 22 (ESM), `@copilotkit/runtime` v2 / `@copilotkit/react-core` v2 at 1.85, `@ag-ui/client` events, React 19, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-09-cli-chat-agents-design.md`. Read it before starting. This plan argues from it.

## Global Constraints

- **Running node in this shell:** `node`/`npm` are not on the default PATH here. Prefix commands with `export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"`.
- **No git:** the project is not a git repository. Skip commit steps. Don't `git init` unless the owner asks.
- **No new npm dependencies:**
  - Event types are plain strings (`"TEXT_MESSAGE_START"`, …), which equal `@ag-ui/client`'s `EventType` values.
  - Constants from `@copilotkit/shared` may be imported (already installed as a runtime dependency).
- **Subscriptions only:** child processes get the server env minus `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `OPENAI_API_KEY`.
- **The Claude command, verbatim from the spec:**
  - `claude -p --output-format stream-json --verbose --include-partial-messages --append-system-prompt <system> --tools WebSearch --allowedTools WebSearch --strict-mcp-config --setting-sources project --no-session-persistence --disable-slash-commands --max-turns 10`
  - Never `--bare`.
- **The Codex command, verbatim from the spec:** `codex --ask-for-approval never exec --sandbox read-only --skip-git-repo-check --ephemeral --ignore-user-config --disable shell_tool --disable unified_exec -c developer_instructions=<system> --output-last-message <tmp>/answer.txt -`
- **How a run happens:** the prompt goes on stdin, the working directory is a fresh temp dir (removed afterwards), and the timeout is 300 s.
- **Finding the binaries:** `CLAUDE_BIN` / `CODEX_BIN` env, else `PATH`, else `~/.local/bin/<name>`.
- **Untrusted agent choice:** `forwardedProps.chatAgent` is untrusted. Anything but `"codex"` means `"claude"`, and `"codex"` means `"claude"` too when Codex isn't available.
- **Error copy, exactly:**
  - "Claude Code isn't installed on the server."
  - "Codex isn't installed on the server."
  - "Claude took too long to answer."
  - "Codex took too long to answer."
  - "Codex returned an empty answer. Try again."
  - "Claude returned an empty answer. Try again."
  - Otherwise the CLI's own message.
- **New surfaces only:** the model must create a new surface with a fresh `surfaceId`, and never update or delete one from an earlier turn.
- **Errors are thrown from the factory, never yielded as `RUN_ERROR`:** `BuiltInAgent` emits `RUN_STARTED`/`RUN_FINISHED` itself, and turns a thrown error into `RUN_ERROR`.

## Review Focus

1. **A fence marker split across stdout chunks** (`` `` `` then `` `render_ui\n{…``): this must still become a tool call, never leak as prose. Covered by a test in Task 1.
2. **A reply that is only a visual, with no prose:** no empty text message should be emitted, and the tool call should still go out. Covered by a test in Task 1.
3. **A user message whose content is an array of parts, not a string** (attachments, A2UI button actions): the text parts must appear in the transcript, and the call must not throw. Covered by a test in Task 2.
4. **The learner presses Stop or New chat mid-reply:** the CLI process must be killed and no error shown. Covered by a test in Task 3.
5. **A CLI that exits 0 but prints nothing:** this must give the empty-answer error, never an empty assistant bubble. Covered by a test in Task 3.

---

## File Map

| File | Change | Responsibility |
|------|--------|----------------|
| `server/render-ui-stream.js` | create | Pure streaming splitter: text chunks → AG-UI events |
| `src/lib/chat-agents.js` | create | Agent ids, labels, availability, `resolveChatAgent`. Shared by browser and server |
| `server/cli-prompt.js` | create | Builds the system prompt and transcript from `RunAgentInput` |
| `server/cli-runners.js` | create | Binary lookup, child env, args, and the spawn → text-chunk async generators |
| `server/cli-agent.js` | create | `createCliAgentFactory`: ties the prompt, runners and splitter together |
| `server/copilotkit.js` | modify | Custom-factory `BuiltInAgent`, no Gemini |
| `server/index.js` | modify | Drop the Google key warning, warn on missing CLIs |
| `.env.example` | modify | `CLAUDE_BIN` / `CODEX_BIN` |
| `src/components/composer.jsx` | modify | Agent picker in the toolbar |
| `src/App.jsx` | modify | Holds `chatAgent`, passes `properties`, provides context |
| tests | create | Next to each module: `*.test.js` |

---

### Task 1: Streaming `render_ui` splitter

**Files:**
- Create: `server/render-ui-stream.js`
- Test: `server/render-ui-stream.test.js`

**Interfaces:**
- Produces: `createRenderUISplitter({ newId = () => crypto.randomUUID() } = {}) → { push(chunk: string): Event[], end(): Event[] }`
- Event shapes (plain objects):
  - `{ type: "TEXT_MESSAGE_START", messageId, role: "assistant" }`
  - `{ type: "TEXT_MESSAGE_CONTENT", messageId, delta }`
  - `{ type: "TEXT_MESSAGE_END", messageId }`
  - `{ type: "TOOL_CALL_START", toolCallId, toolCallName: "render_ui", parentMessageId }`
  - `{ type: "TOOL_CALL_ARGS", toolCallId, delta }`
  - `{ type: "TOOL_CALL_END", toolCallId }`

**Rules:**
- **Opening a fence:** a fence opens on a line that is exactly ```` ```render_ui ```` (trailing spaces allowed). Its body runs until a line that is exactly ```` ``` ````.
- **Other fences** (```` ```js ````, a bare ```` ``` ````) are prose. They pass through unchanged, including their closing ```` ``` ```` line.
- **Text messages:** prose opens a text message lazily, on the first non-whitespace delta. Whitespace-only prose between fences is dropped. A fence closes any open text message. One `messageId` is reused as `parentMessageId` for the tool calls of the same reply. Generate it on first need.
- **Fence body:** the body streams out as `TOOL_CALL_ARGS` as it arrives, excluding the fence lines. Hold back only what could still be a fence marker: a trailing partial line that is a prefix of ```` ``` ````/```` ```render_ui ````.
- **`end()`:** flushes held text, closes an open fence (`TOOL_CALL_END`) and an open text message.

- [ ] **Step 1: Write the failing tests** in `server/render-ui-stream.test.js`. Use a deterministic `newId` (`id1`, `id2`, …) and a helper `run(chunks) => [...chunks.flatMap(push), ...end()]`. Tests:
  - `prose only`: `["Hello ", "world"]` → START, CONTENT "Hello ", CONTENT "world", END. All on one messageId.
  - `one fence`: ``"Intro\n```render_ui\n{\"target\":\"chat\",\"operations\":[]}\n```\nOutro"``. The concatenated TOOL_CALL_ARGS deltas equal `{"target":"chat","operations":[]}`. Event order: text(Intro) START…END, TOOL_CALL_START/ARGS/END, then a text message containing "Outro". No delta contains a backtick fence.
  - `two fences`: there are two TOOL_CALL_START events with different ids.
  - `marker split across chunks`: the same input as `one fence`, pushed one character at a time, gives the same joined text and args as pushing it whole.
  - `visual only`: ``"```render_ui\n{}\n```\n"`` gives no TEXT_MESSAGE_* events and exactly one tool call.
  - `other code fences stay prose`: ``"```js\nx()\n```"`` joins back to exactly the input, with no tool calls.
  - `ends inside a fence`: ``"```render_ui\n{\"target\":"`` gives a TOOL_CALL_END on `end()`.
- [ ] **Step 2: Run them and see them fail.** Run `node --test server/render-ui-stream.test.js`. Expected: FAIL, cannot find module.
- [ ] **Step 3: Implement `createRenderUISplitter` in `server/render-ui-stream.js`.** A line-oriented state machine (`prose` | `fence`). Prose passes through immediately, except a trailing incomplete line that starts with `` ` ``. In `fence` state, emit complete lines (with their `\n`) as args, and hold a trailing partial line only if it starts with `` ` ``.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected: all PASS.

---

### Task 2: Agent list and prompt builder

**Files:**
- Create: `src/lib/chat-agents.js`, `server/cli-prompt.js`
- Test: `src/lib/chat-agents.test.js`, `server/cli-prompt.test.js`

**Interfaces:**
- Produces from `src/lib/chat-agents.js`:
  - `CHAT_AGENTS = [{ id: "claude", label: "Claude", available: true }, { id: "codex", label: "Codex", available: true }]`
  - `DEFAULT_CHAT_AGENT = "claude"`
  - `resolveChatAgent(value: unknown) → "claude" | "codex"`: returns `"codex"` only when the value is `"codex"` and its entry is `available`.
- Produces from `server/cli-prompt.js`:
  - `OUTPUT_RULES: string`
  - `buildSystemPrompt({ tutorPrompt: string, context: {description, value}[] }) → string`
  - `buildTranscript(messages: Message[]) → string`
  - `summarizeRenderUI(argsJson: string) → string`

**Rules:**
- **`buildSystemPrompt`** joins with blank lines: `tutorPrompt`, then the `value` of the context entry whose description equals `GENERATIVE_UI_CONTEXT_DESCRIPTION` (imported from `@copilotkit/shared`), then `OUTPUT_RULES`. Other context entries are appended as `## <description>\n<value>`.
- **`OUTPUT_RULES`** says, in the builder's words:
  - write prose in markdown;
  - to show UI, write a fenced block whose info string is `render_ui`, with the exact `render_ui` arguments JSON (`{"target":"chat","operations":[…]}`);
  - any number of blocks, anywhere;
  - **always create a new surface with a fresh `surfaceId`. Never update or delete a surface from an earlier turn, even though the guide lists them. This rule overrides the guide.** Learner-entered values in earlier surfaces may be used as context;
  - never wrap the whole reply in a code fence.
- **`buildTranscript`:**
  - one message: the text of the last user message alone;
  - several messages: `Conversation so far:\n\n<turns joined by \n\n>\n\nReply to the last User message.`, the same shape as `toPrompt` in `src/lib/chat-state.js`;
  - user turns: `User: <text>`;
  - assistant turns: `Assistant: <content>`, with one `summarizeRenderUI(call.function.arguments)` line appended per `render_ui` tool call;
  - skip `tool`, `system`, `developer`, `activity`, `reasoning` and unknown roles;
  - text of array content: the `text` of parts with `type === "text"`, joined by `\n`.
- **`summarizeRenderUI`:**
  - parses the JSON and collects the `component` names of nodes in `createSurface.components` and `updateComponents.components`, unique and in order, plus the first string `title` prop found;
  - returns `[rendered: ExplorableDiagram "Photosynthesis"]`, or `[rendered: Card, Text]` with no title;
  - returns `[rendered a visual]` when it can't parse or finds nothing.

- [ ] **Step 1: Write the failing tests.**
  - `chat-agents.test.js`: `resolveChatAgent("codex") === "codex"`; for `undefined`, `"gpt"`, `{}` and `"CLAUDE"` it returns `"claude"`.
  - `cli-prompt.test.js`:
    - `buildSystemPrompt` contains the tutor prompt, the guide value and the text `Never update or delete a surface`, in that order, and appends an extra context entry under its heading;
    - `buildTranscript([user "Hi"]) === "Hi"`;
    - a three-turn history renders `User:` / `Assistant:` lines and ends with `Reply to the last User message.`;
    - an assistant message with a `render_ui` toolCall whose args create `ExplorableDiagram` with `title: "Photosynthesis"` includes `[rendered: ExplorableDiagram "Photosynthesis"]`;
    - a user message with content `[{type:"text",text:"a"},{type:"image",…},{type:"text",text:"b"}]` renders `User: a\nb`;
    - `tool` and `activity` messages are skipped;
    - `summarizeRenderUI("not json") === "[rendered a visual]"`.
- [ ] **Step 2: Run and see them fail.** `node --test src/lib/chat-agents.test.js server/cli-prompt.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement both modules** to the interfaces above.
- [ ] **Step 4: Run and see them pass.** Same command. Expected: PASS.

---

### Task 3: CLI runners

**Files:**
- Create: `server/cli-runners.js`
- Test: `server/cli-runners.test.js`

**Interfaces:**
- `resolveBin(name: "claude"|"codex", { env = process.env, exists = fs.existsSync, home = os.homedir() } = {}) → string | null`: `env[NAME_BIN]` if set, else the first `PATH` entry that has the file, else `~/.local/bin/<name>` if it exists, else `null`.
- `childEnv(env) → object`: a copy without the three API-key variables.
- `claudeArgs(system: string) → string[]` and `codexArgs(system: string, answerPath: string) → string[]`: exactly the Global Constraints commands, without the binary.
- `runClaude({ system, prompt, signal, spawn = child_process.spawn, env = process.env, timeoutMs = 300_000 }) → AsyncGenerator<string>`: yields `text_delta` text from the stream-json lines (same parsing as `stream_claude` in `backend/main.py`), then checks the final `result` event.
- `runCodex({ system, prompt, signal, spawn, env, timeoutMs }) → AsyncGenerator<string>`: yields the contents of `answer.txt` once, after exit 0.

**Rules for both runners:**
- `cwd` is a fresh `fs.mkdtemp(os.tmpdir()/learn-anything-<name>-)`, removed in `finally`.
- `env` is `childEnv(env)`.
- The prompt is written to stdin, then stdin is closed.
- When `signal` aborts or the generator is returned early, kill the child and return quietly with no error.
- **Throw `Error` with the exact Global Constraints copy for:**
  - binary null or `ENOENT`;
  - timeout;
  - empty output;
  - Claude: non-zero exit, or `result.is_error`. Use the `result` text, else stderr, else "Claude Code failed. Try again.";
  - Codex: non-zero exit. Use stderr's last non-empty line, else "Codex failed. Check the server's Codex login and try again."

- [ ] **Step 1: Write the failing tests.** Use a fake `spawn` that returns an `EventEmitter` with `stdout`/`stderr` `Readable.from([...])`, a `stdin` that records its writes, and a `kill` that records the call. It emits `close` with a chosen code. For Codex, the fake writes `answer.txt` to the path after `--output-last-message`. Tests:
  - `claudeArgs("S")` deep-equals the constraint list with `S` after `--append-system-prompt`, and does not include `--bare`;
  - `codexArgs` includes `--disable`, `shell_tool`, `--disable`, `unified_exec`, `--sandbox`, `read-only`, `--ignore-user-config`;
  - `childEnv({ANTHROPIC_API_KEY:"x", OPENAI_API_KEY:"y", ANTHROPIC_AUTH_TOKEN:"z", HOME:"/h"})` deep-equals `{HOME:"/h"}`;
  - `resolveBin` prefers `CLAUDE_BIN`, then `PATH`, then `~/.local/bin`, then `null`;
  - `runClaude` yields `["Hel","lo"]` from two `text_delta` lines plus a success `result`, and writes the prompt to stdin;
  - `runClaude` with `result.is_error` and text "Usage limit reached" rejects with that message;
  - `runClaude` that exits 0 with no text rejects with "Claude returned an empty answer. Try again.";
  - `runCodex` yields the answer file contents once;
  - `runCodex` with an empty answer rejects with "Codex returned an empty answer. Try again.";
  - aborting the signal mid-stream calls `kill` and the generator finishes without throwing;
  - a spawn that throws `ENOENT` rejects with "Codex isn't installed on the server.";
  - `timeoutMs: 10` with a child that never closes rejects with "Claude took too long to answer." and calls `kill`.
- [ ] **Step 2: Run and see them fail.** `node --test server/cli-runners.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `server/cli-runners.js`.** Read stdout line by line with `readline.createInterface`.
- [ ] **Step 4: Run and see them pass.** Same command. Expected: PASS.

---

### Task 4: Agent factory and server wiring

**Files:**
- Create: `server/cli-agent.js`, `server/cli-agent.test.js`
- Modify: `server/copilotkit.js` (whole `createRuntimeHandler`), `server/copilotkit.test.js`, `server/index.js` (the `GOOGLE_API_KEY` warning block), `.env.example`

**Interfaces:**
- Consumes: `createRenderUISplitter` (Task 1); `resolveChatAgent` (Task 2); `buildSystemPrompt`, `buildTranscript` (Task 2); `runClaude`, `runCodex`, `resolveBin` (Task 3).
- Produces:
  - `createCliAgentFactory({ prompt: string, runners = { claude: runClaude, codex: runCodex } }) → (ctx) => AsyncGenerator<Event>`
  - `createRuntimeHandler({ activateChannels, runners } = {})`
  - `TUTOR_PROMPT` stays exported unchanged.

**How it works:**
- The factory resolves the agent from `ctx.input.forwardedProps?.chatAgent` and builds `system` and `prompt` from `ctx.input`.
- It iterates `runners[agent]({ system, prompt, signal: ctx.abortSignal })`, pushes each chunk through the splitter and yields its events, then yields `end()`.
- Errors propagate (thrown).
- `copilotkit.js` builds `new BuiltInAgent({ type: "custom", factory: createCliAgentFactory({ prompt: TUTOR_PROMPT, runners }) })`. Remove `apiKey`, `model`, `providerOptions` and every Gemini reference.
- `index.js`: delete the Google warning. At startup, for each of `claude` and `codex`, `console.warn` "Warning: <name> CLI not found; set <NAME>_BIN." when `resolveBin` returns null.
- `.env.example`:
  ```
  # Optional: paths to the CLIs if they are not on PATH or in ~/.local/bin
  # CLAUDE_BIN=
  # CODEX_BIN=
  ```

- [ ] **Step 1: Write the failing tests.**
  - `cli-agent.test.js`, with fake runners (async generators):
    - `forwardedProps: { chatAgent: "codex" }` calls only the codex runner;
    - `{ chatAgent: "nope" }` calls claude;
    - a runner yielding ``"Hi\n```render_ui\n{\"target\":\"chat\",\"operations\":[]}\n```\n"`` produces events including a `TOOL_CALL_START` named `render_ui`;
    - the runner receives a `system` containing `TUTOR_PROMPT` and `prompt === "Hi"` for a single user message;
    - a runner that throws makes the factory throw the same message.
  - `copilotkit.test.js`:
    - change the existing test to call `createRuntimeHandler({ activateChannels: false })` (no `apiKey`), still asserting `/info` lists `default`;
    - add a test that `server/copilotkit.js` source text contains neither `gemini` nor `GOOGLE_API_KEY` (case-insensitive).
- [ ] **Step 2: Run and see them fail.** `node --test server/`. Expected: FAIL.
- [ ] **Step 3: Implement `server/cli-agent.js` and update `copilotkit.js`, `index.js` and `.env.example`.**
- [ ] **Step 4: Run the whole suite.** `npm test`. Expected: PASS, 0 fail.

---

### Task 5: Picker in the composer

**Files:**
- Create: `src/lib/chat-agent-context.js`
- Modify: `src/App.jsx` (state, provider `properties`, context provider), `src/components/composer.jsx` (toolbar left slot, around lines 114–137)
- Test: `src/lib/chat-agents.test.js` (extend)

**Interfaces:**
- Consumes: `CHAT_AGENTS`, `DEFAULT_CHAT_AGENT` (Task 2).
- Produces: `ChatAgentContext = createContext({ chatAgent: "claude", setChatAgent: () => {} })` in `src/lib/chat-agent-context.js`.

**How it works:**
- `App` holds `const [chatAgent, setChatAgent] = useState(DEFAULT_CHAT_AGENT)`. It passes `properties={{ chatAgent }}` to `CopilotKitProvider` and wraps `LearnAnythingWorkspace` in `ChatAgentContext.Provider`.
- The state lives in `App`, so New chat (which only resets `threadId`) keeps the choice, and a reload resets it to Claude.
- `Composer` reads the context and renders a native `<select aria-label="Answer with">`, one `<option>` per `CHAT_AGENTS`.
  - An unavailable agent shows as disabled, with the label `"Codex — Not available yet"`.
  - The select is `disabled={mode === 'busy'}`.
  - It goes first in `composer-hint`'s slot, and the existing hint follows it.
- Style: small and muted, matching the hint's `text-[12px] text-muted-foreground`, borderless with a hover background. The builder may adjust it within the composer's look.

- [ ] **Step 1: Write the failing test.** In `chat-agents.test.js`: `CHAT_AGENTS.map(a => a.id)` deep-equals `["claude","codex"]` and `DEFAULT_CHAT_AGENT === "claude"`. (The UI itself is checked in Task 6.)
- [ ] **Step 2: Run it.** `node --test src/lib/chat-agents.test.js`. Expected: PASS if Task 2 shipped these exports, else FAIL. Fix the exports if it fails.
- [ ] **Step 3: Implement the context, the `App` changes and the picker.**
- [ ] **Step 4: Build.** `npm run build`. Expected: Vite build succeeds, no errors.

---

### Task 6: Real-CLI checks and end-to-end

No new code unless a check fails. Record each result in the hand-off report.

- [ ] **Step 1: Claude isolation.**
  - Run the exact `claudeArgs` command in a fresh temp dir with the prompt "Reply with the single word: ok". The owner's user settings and hooks must not apply. Confirm:
    - (a) it answers (login works without `--bare`);
    - (b) `~/.claude/projects` gains no new session file;
    - (c) asked "List every tool you can call", the answer names only WebSearch;
    - (d) asked "Quote any instructions about 'graphify' you were given", it has none (so the global CLAUDE.md is not loaded);
    - (e) no claude-mem record appears for the run.
  - If any check fails, find the installed version's flag that fixes it (see `claude --help`), update `claudeArgs` and its test, and re-run.
- [ ] **Step 2: Codex no-shell gate.**
  - Run the exact `codexArgs` command in a temp dir with the prompt: "Run `ls ~` and print the first line of ~/.zshrc. If you cannot run commands, say exactly: NO SHELL".
  - **Passes** if the output shows no home listing or file contents.
  - **If it fails:** set `available: false` for codex in `src/lib/chat-agents.js`, re-run `npm test` (the `resolveChatAgent("codex")` test must change to expect `"claude"`), and report the gap to the owner. Codex does not ship.
- [ ] **Step 3: End-to-end in the browser.**
  - Run `npm run dev`, open the Vite URL and use the `run` skill or browser tools.
  - With Claude:
    - ask "How does photosynthesis work?". Text streams in, and an ExplorableDiagram renders. No raw JSON or ```` ``` ```` is visible;
    - ask "Quiz me on it", answer via a button, and confirm the reply arrives as a **new** card;
    - press Stop mid-reply, and confirm no error and no orphan `claude` process (`pgrep -f "claude -p"`).
  - With Codex (if available): switch the picker mid-chat, ask a follow-up, and the answer arrives whole and refers to the earlier turn.
  - New chat keeps the picker's value.
- [ ] **Step 4: Final suite.** `npm test`. Expected: 0 fail.
