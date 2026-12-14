import { findChatModel, resolveChatSelection } from "../src/lib/chat-agents.js"
import { START_NOW, buildSystemPrompt, buildTranscript } from "./cli-prompt.js"
import { createRenderUISplitter } from "./render-ui-stream.js"
import { runClaude, runCodex } from "./cli-runners.js"

export const MAX_CONCURRENT_RUNS = 2

export function createCliAgentFactory({ prompt, runners = { claude: runClaude, codex: runCodex }, maxConcurrent = MAX_CONCURRENT_RUNS }) {
  let running = 0
  return async function* cliAgent(ctx) {
    const input = ctx.input ?? {}
    const { agent, chatModel, chatSpeed } = resolveChatSelection(input.forwardedProps)
    const { pictures } = findChatModel(chatModel).model
    const system = buildSystemPrompt({ tutorPrompt: prompt, context: input.context ?? [], pictures })
    const messages = input.messages ?? []
    const transcript = buildTranscript(messages)
    // buildTranscript wraps multi-turn history even when it holds no user turn, so check for one explicitly.
    if (!messages.some((m) => m.role === "user") || !transcript || !transcript.trim()) throw new Error("Nothing to answer.")

    if (running >= maxConcurrent) throw new Error("Too many answers are running at once. Try again in a moment.")
    running++
    try {
      const splitter = createRenderUISplitter()
      for await (const chunk of runners[agent]({ system, prompt: pictures ? `${transcript}\n\n${START_NOW}` : transcript, signal: ctx.abortSignal, model: chatModel, fast: chatSpeed === "fast" })) {
        for (const event of splitter.push(chunk)) yield event
      }
      for (const event of splitter.end()) yield event
    } finally {
      running--
    }
  }
}
