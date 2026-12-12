# Chat on Claude Code and Codex: design

Status: waiting for approval. Nothing here is built yet.

## Intent

The chat runs on Gemini today through the Node CopilotKit server (`server/copilotkit.js`), which needs a `GOOGLE_API_KEY`. The owner wants the chat to run on their Claude and ChatGPT subscriptions instead. Those subscriptions are reached only through the logged-in `claude` (Claude Code) and `codex` (Codex) command-line tools on this machine, so every chat turn must be answered by one of those two CLIs.

## What was decided

- Every chat turn is answered by the local `claude` or `codex` CLI. Gemini is removed.
- **Approach A:** the Node CopilotKit server runs the CLIs itself. The Python backend (`backend/main.py`) is not used for chat.
- A picker in the composer chooses Claude or Codex. It defaults to Claude, can be switched at any time, and the choice travels with each message.
- First version: just Claude or Codex. Each CLI uses its own default model. No model, effort or speed menu yet.

Everything else below is a proposal. The ones most worth checking are under "Calls to check".

## Goals

- No Gemini or API key is needed to chat. Both CLIs bill the owner's subscriptions.
- The A2UI visuals keep working with both agents: standard components, the shadcn Button/Badge/Divider overrides, and `ExplorableDiagram`.
- Claude replies stream in as they are written. Codex replies arrive in one piece (Codex does not stream text).
- Switching agent mid-chat works: the other CLI gets the whole conversation so far.
- Failures show up in the chat as a clear message: CLI missing, not logged in, usage limit, timeout, empty answer.
- Stopping a reply (Stop button or New chat) kills the CLI process.

## Non-goals

- A model / effort / speed menu (`backend/agent_models.json`). It can come later.
- Changing or deleting the Python backend. It stays as it is.
- Fixing the port clash: `server/index.js` and the Python backend both default to port 8000, and Vite proxies `/api` to 8000. The chat only needs the Node server running.
- Serving other people. Every chat runs on the owner's accounts, and the server stays bound to `127.0.0.1`.
- Remembering the picker choice across page reloads.

## Anti-goals (failure even if it "works")

- A chat message can make a CLI write files, run shell commands, or change anything on the machine. Prompts are user input.
- A run quietly bills an API key instead of the subscription. If `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is set in the environment, the CLIs would prefer it.
- A reply shows raw A2UI JSON or fence markers to the learner instead of rendered components.
- Gemini still answers when the picker says Claude or Codex.

## Approaches considered

- **A. Node runs the CLIs directly (picked).** A custom CopilotKit agent spawns `claude` or `codex`, reads back prose plus A2UI JSON, and turns it into `render_ui` events. One server, no port clash. Cost: the safe CLI settings already in `backend/main.py` are rewritten in JavaScript.
- **B. Node forwards to the Python backend.** Same custom agent, but it calls Python's `/process/stream`. Keeps the CLI code in one place. Cost: two servers, the port clash has to be fixed, an extra hop, and the Python system prompt has to move from openui-lang to A2UI.
- **Ruled out: community AI SDK providers for Claude Code and Codex.** They would plug into CopilotKit's normal agent, but as far as we know they don't support custom tools like `render_ui`, so the A2UI visuals would break. Not verified.

## How it works

```
Composer picker (Claude | Codex)
  → CopilotKitProvider properties={{ chatAgent }}
  → merged into forwardedProps of every run
  → POST /api/copilotkit
  → GenerativeUIMiddleware adds the render_ui tool and the A2UI guide to input.context
  → BuiltInAgent { type: "custom", factory }
      reads forwardedProps.chatAgent, builds one prompt, spawns the CLI
      parses stdout: prose → TEXT_MESSAGE_* events, render_ui blocks → TOOL_CALL_* events
  → GenerativeUIMiddleware validates the A2UI ops, emits surfaces, and adds the tool results
  → browser renders with learnAnythingUI + a2uiTheme (unchanged)
```

What was confirmed by reading the installed `@copilotkit` packages (v1.85):

- `BuiltInAgent` accepts `{ type: "custom", factory: (ctx) => AsyncIterable<BaseEvent> }`. `ctx` carries `input` (a `RunAgentInput`: messages, tools, context, forwardedProps) and `abortSignal`.
- `CopilotKitProvider`'s `properties` are merged into `forwardedProps` on every run (`getPropertiesForAgent` in `@copilotkit/core`).
- `GenerativeUIMiddleware` puts the `render_ui` tool into `input.tools` and the A2UI authoring guide into `input.context` (description `GENERATIVE_UI_CONTEXT_DESCRIPTION`). It watches `TOOL_CALL_START/ARGS/END` events named `render_ui`. It parses the args incrementally, validates each operation against the catalog, and emits the surface events. When the run ends it adds a `TOOL_CALL_RESULT` for every `render_ui` call that has none. It also accepts `operations` sent as a JSON string.

### Server: the CLI agent (`server/cli-agent.js`, new)

**Choosing the agent.** Read `ctx.input.forwardedProps.chatAgent`. It comes from the browser and isn't trusted: anything other than `"codex"` means `"claude"`.

**Building the prompt.** Both CLIs take one prompt per run, so every run gets the full conversation:

- *System part:* `TUTOR_PROMPT` + the A2UI guide taken from `input.context` + the output rules below. Claude gets it through `--append-system-prompt`. Codex gets it through `-c developer_instructions=…`, as `backend/main.py` already does.
- *User part:* a transcript of `input.messages`, in the same style as `toPrompt` in `src/lib/chat-state.js` ("Conversation so far: … Reply to the last User message."). Earlier assistant turns are shown as their prose plus a compact note of what they rendered, for example `[rendered: ExplorableDiagram "Photosynthesis"]`. That way the model knows what's on screen without the full JSON. Button actions the learner triggered show up as user turns. The builder confirms how they arrive in `input.messages`.

**Output rules given to the model.** Write normal prose. To show UI, write a fenced block:

````
```render_ui
{"target": "chat", "operations": [ …A2UI v1.0 operations… ]}
```
````

The block can appear anywhere in the reply, and there can be more than one. The JSON is exactly the `render_ui` tool's arguments.

**New surfaces only (decided).** The output rules tell the model to always create a new surface with a fresh `surfaceId`, and never to update or delete one from an earlier turn. For example, a quiz answer appears as a new card below the question rather than being revealed inside it. The middleware's guide lists existing surfaces and invites updates, so the rules must say plainly that this overrides it. The data the learner entered in earlier surfaces (which the guide includes) may still be used as context.

**Parsing the output (`server/render-ui-stream.js`, new, pure).** A streaming splitter that takes text chunks and emits:

- prose outside fences → `TEXT_MESSAGE_START` / `TEXT_MESSAGE_CONTENT` / `TEXT_MESSAGE_END`
- each `render_ui` fence → `TOOL_CALL_START` (name `render_ui`, new id), `TOOL_CALL_ARGS` with the fence body streamed as it arrives, then `TOOL_CALL_END` when the fence closes

Fence markers split across chunks must work. Ordinary code fences (`js`, `python`, …) stay in the prose. If the output ends inside a `render_ui` fence, the call is ended anyway, and the middleware reports the truncation.

**Claude run, isolated from the owner's own Claude Code setup (decided).**
`claude -p --output-format stream-json --verbose --include-partial-messages --append-system-prompt <system> --tools WebSearch --allowedTools WebSearch --strict-mcp-config --setting-sources project --no-session-persistence --disable-slash-commands --max-turns 10`
- The prompt goes on stdin. The working directory is a fresh temp dir, so the `project` setting source finds nothing.
- Leaves out: the owner's settings, the global CLAUDE.md, plugins (including claude-mem), hooks, MCP servers, skills and slash commands. No session file is saved. Nothing is kept.
- **Not `--bare`.** It skips keychain reads, which is probably where the subscription login lives.
- **The builder verifies all of these with real runs:**
  - login still works;
  - no hook or plugin runs. With a scratch hook added in a test user settings file, it must not fire.
  - the global CLAUDE.md is not loaded.
  - only WebSearch is offered.
  - If a flag doesn't do what's expected on the installed version, find the flag that does. Don't drop the requirement.
- Text comes from the `content_block_delta` / `text_delta` events (the same as `stream_claude` in `backend/main.py`). The final `result` event decides success or error.
- Tools: WebSearch only. The tutor prompt forbids invented sources, and search lets it cite real ones.

**Codex run, with no shell (decided).**
`codex --ask-for-approval never exec --sandbox read-only --skip-git-repo-check --ephemeral --ignore-user-config --disable shell_tool --disable unified_exec -c developer_instructions=<system> --output-last-message <tmp>/answer.txt -`
- The prompt goes on stdin, run in a temp dir, which is the same as `run_codex` in `backend/main.py`. When it exits, the whole answer goes through the same splitter in one chunk.
- `--sandbox read-only` alone still lets Codex run `cat`/`ls` anywhere the owner can read. Turning off `shell_tool` and `unified_exec` (feature names from `codex features list`, v0.174) should remove command running entirely.
- **Gate:**
  - **The check:** with a real run, ask Codex to list `~` and print a file outside its temp dir. It must not be able to.
  - **If it still can:** Codex waits. The picker ships showing Codex disabled with the hint "Not available yet", the server refuses `chatAgent: "codex"`, and the gap is reported to the owner.
  - **Ship anyway?** No. Codex does not ship while it can read the machine.

**For both.**
- **Subscription only.** Child processes get the server's environment minus `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `OPENAI_API_KEY`.
- **Finding the binaries.** Use `CLAUDE_BIN` / `CODEX_BIN` if set, else search `PATH`, else `~/.local/bin/<name>`. (On this machine both live in `~/.local/bin`, which isn't always on `PATH`.)
- **Timeout.** 300 s, then kill. `ctx.abortSignal` kills the child at once.
- **Errors** are thrown from the factory as an `Error` with a plain message. They are not yielded as `RUN_ERROR`, because `BuiltInAgent` adds `RUN_FINISHED` after whatever the factory yields (checked in v1.85). Messages:
  - CLI not found: "Claude Code isn't installed on the server." / "Codex isn't installed on the server."
  - Non-zero exit or `is_error`: the CLI's own message when there is one. Usage-limit and login messages pass through as-is.
  - Timeout: "Claude took too long to answer." (or Codex)
  - Empty answer: "Codex returned an empty answer. Try again."
- **The event sequence:** `BuiltInAgent` adds `RUN_FINISHED` itself (checked). The builder checks `RUN_STARTED` the same way.
- **Stopping:** the Stop button closes the request, and that reaches `ctx.abortSignal` (checked).
- `src/hooks/use-chat.js` (the old `/process/stream` path) isn't used by `App.jsx` and is left alone.

### Server wiring (`server/copilotkit.js`, `server/index.js`, `.env.example`)

- `createRuntimeHandler` builds `new BuiltInAgent({ type: "custom", factory: createCliAgentFactory({ prompt: TUTOR_PROMPT }) })`. The `apiKey`, `model` and Google `providerOptions` options go away. Tests can inject a fake spawn.
- `server/index.js`: drop the `GOOGLE_API_KEY` warning. At startup, warn for each CLI that can't be found.
- `.env.example`: replace `GOOGLE_API_KEY=` with commented `CLAUDE_BIN=` / `CODEX_BIN=`.
- `GenerativeUIMiddleware` attaches whenever the client sends the "tool" transport, whatever the agent type (checked).

### Browser: the picker

- `App.jsx` holds `chatAgent` state (`"claude"` by default) and passes `properties={{ chatAgent }}` to `CopilotKitProvider`.
- `Composer` (`src/components/composer.jsx`) shows a small select in the toolbar's left slot, where the "Enter to send" hint is today, labelled "Claude" / "Codex". The hint moves to its right, or hides on narrow screens as it does now.
  ```
  [ Ask about any topic                          ]
  [ Claude ▾   Enter to send · Shift ↵ new line (↑) ]
  ```
- The picker is disabled while a reply is generating. It keeps its value across "New chat" (my call: the last choice is the likeliest next one) and resets to Claude on reload.
- The welcome-screen suggestions are unchanged.

### Tests (`node --test`)

- `render-ui-stream`: prose only; one fence; several fences; prose before and after; fence markers split across chunks; non-`render_ui` code fences left in the prose; output ending inside a fence.
- Prompt building: the A2UI guide is picked out of `input.context`; transcript format; rendered surfaces summarized; untrusted `chatAgent` values fall back to Claude.
- CLI args and environment: API-key variables stripped; the isolation and no-shell flags are present for each CLI.
- Output rules: the system prompt includes the new-surfaces-only rule.
- Manual checks with the real CLIs (not in `node --test`): the Claude isolation checks and the Codex no-shell gate above.
- `copilotkit.test.js`: `/info` still lists the default agent without any API key.
- A run with a faked spawn that prints a `render_ui` fence produces `TOOL_CALL_*` events named `render_ui`.

## Calls to check

1. **Fenced `render_ui` blocks instead of real tool calls.** Neither CLI can call CopilotKit's tool, so the model writes the tool's arguments as text and the server replays them as a tool call. If the JSON is bad, the middleware rejects it and the learner sees a failed surface. The model doesn't get a retry within the same run.
2. **Claude gets WebSearch only. Codex gets no tools that run commands.** Nothing can write files or read the machine. Codex is gated on proving that.
3. **The full transcript is resent every turn,** with earlier visuals summarized rather than resent. Long chats cost more each turn, but switching agents mid-chat just works.
4. **The picker keeps its choice across New chat.**
5. **API-key environment variables are stripped** so runs always use the subscriptions.

Decided by the owner after review:
- Claude runs are fully isolated from the owner's Claude Code setup. Nothing is kept, not even claude-mem.
- Codex waits if it can't be stopped from reading files.
- The tutor only adds new visuals. It never edits earlier ones.

## Left to the builder

- How button clicks inside A2UI surfaces arrive in `input.messages`, and how to show them in the transcript.
- Whether the factory must emit `RUN_STARTED` / `RUN_FINISHED`, and the exact message/tool-call ids.
- Picker styling, within the existing composer look.
- Exact wording of the output rules in the prompt.

## Noticed, not in scope

- `TUTOR_PROMPT` asks for 3–8 diagram parts, but `explorableDiagramSchema` allows 2–10.
