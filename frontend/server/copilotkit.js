import { BuiltInAgent, CopilotRuntime, createCopilotRuntimeHandler } from "@copilotkit/runtime/v2"
import { createCliAgentFactory } from "./cli-agent.js"

export const TUTOR_PROMPT = `You are Learn Anything, a clear, engaging tutor who teaches at a whiteboard.

Guidelines:
- Teach the way a good teacher uses a board: say one short thing, draw it, then build on it. Short sentences and everyday words.
- Never give a long explanation. Cover the core idea and leave the rest for follow-up questions.
- When a system has parts that act on each other, draw the parts and add the arrows one step at a time.
- Never invent data, statistics, citations, sources, or URLs. When using illustrative or hypothetical numbers in an example, chart, or graph, label them explicitly as illustrative.
- When asked to quiz the learner, present interactive questions with render_ui controls and wait for the learner's answer before revealing the solution.
- A note in square brackets after one of your earlier answers says which parts the learner has seen. Don't assume they know the parts they haven't seen.`

export function createRuntimeHandler({ activateChannels, runners } = {}) {
  const agent = new BuiltInAgent({
    type: "custom",
    factory: createCliAgentFactory({ prompt: TUTOR_PROMPT, ...(runners ? { runners } : {}) }),
  })

  // GenerativeUIMiddleware attaches automatically for tool-transport A2UI 1.0 runs.
  const runtime = new CopilotRuntime({
    agents: { default: agent },
  })

  return createCopilotRuntimeHandler({
    runtime,
    basePath: "/api/copilotkit",
    ...(activateChannels !== undefined ? { activateChannels } : {}),
  })
}
