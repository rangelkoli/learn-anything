// Shared by the browser and the Node server: keep this free of Node-only imports.

/**
 * Every model the picker offers, grouped by the CLI that runs it. Model ids are passed to the
 * CLIs as-is and are unique across agents, so a model id alone names its agent.
 * `fast`: the CLI can run this model in its faster, costlier tier from a one-shot run.
 * `hint`: a few words on what the model is good for, shown beside it in the picker.
 * `pictures`: the model makes its own pictures, because it draws accurately and starts its answer without
 *   planning them for a minute. The others describe diagrams that the app draws.
 */
export const CHAT_AGENTS = [
  {
    id: 'claude',
    label: 'Claude',
    fastNote: 'Up to 2.5x faster. Billed to usage credits.',
    models: [
      { id: 'claude-opus-5-5', label: 'Opus 5.5', hint: 'Strong on hard topics', fast: true, pictures: true },
      // Claude Code only turns fast mode on for Fable from an interactive session.
      { id: 'claude-fable-5-2', label: 'Fable 5.2', hint: 'Most capable', fast: false, pictures: false },
      { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', hint: 'Balanced for everyday', fast: false, pictures: false },
      { id: 'claude-haiku-5-5', label: 'Haiku 5.5', hint: 'Quick and light', fast: false, pictures: false },
    ],
  },
  {
    id: 'codex',
    label: 'Codex',
    fastNote: 'Up to 2x faster. Uses more of your plan.',
    models: [
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', hint: 'Everyday go-to', fast: true, pictures: true },
      { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', hint: 'Complex problems', fast: true, pictures: true },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', hint: 'For easier questions', fast: true, pictures: false },
    ],
  },
]

export const DEFAULT_CHAT_SELECTION = { chatModel: 'claude-opus-5-5', chatSpeed: 'standard' }

/** The agent and model entry for a model id, or undefined for anything else. */
export function findChatModel(id) {
  for (const agent of CHAT_AGENTS) {
    const model = agent.models.find((entry) => entry.id === id)
    if (model) return { agent, model }
  }
}

/**
 * Untrusted input in, a selection the CLIs can run out: an unknown model becomes the whole
 * default selection, and fast survives only on a model that supports it.
 */
export function resolveChatSelection(input) {
  const found = findChatModel(input?.chatModel)
  if (!found) return resolveChatSelection(DEFAULT_CHAT_SELECTION)
  const chatSpeed = found.model.fast && input?.chatSpeed === 'fast' ? 'fast' : 'standard'
  return { agent: found.agent.id, chatModel: found.model.id, chatSpeed }
}
