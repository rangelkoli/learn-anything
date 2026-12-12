import { useLayoutEffect, useRef } from 'react'
import { CopilotChatConfigurationProvider, CopilotChatMessageView } from '@copilotkit/react-core/v2'
import { REHYPE_PLUGINS } from '@/lib/markdown'

const SURFACE = '[data-generative-ui-chat-surface]'
// Slot props: CopilotKit hands these down to the Streamdown that renders each answer.
const ASSISTANT_MESSAGE = { markdownRenderer: { rehypePlugins: REHYPE_PLUGINS } }

/**
 * One exchange: the learner's question and the reply under it. Its surfaces live under the
 * exchange's own thread, so they render and their buttons work whatever the agent did since.
 * Pass `messages` to show only some of them.
 */
export function ExchangeView({ exchange, messages = exchange.messages, isRunning = false, dimmed = false }) {
  const ref = useRef(null)

  // While another answer streams, CopilotKit drops button presses silently, so pause the visuals.
  useLayoutEffect(() => {
    for (const surface of ref.current?.querySelectorAll(SURFACE) ?? []) {
      surface.inert = dimmed
      if (dimmed) surface.title = 'Wait for the current answer'
      else surface.removeAttribute('title')
    }
  })

  return (
    <div ref={ref} data-copilotkit="true" className={dimmed ? 'exchange exchange-dimmed' : 'exchange'}>
      <CopilotChatConfigurationProvider threadId={exchange.threadId} hasExplicitThreadId={false}>
        <CopilotChatMessageView messages={messages} isRunning={isRunning} assistantMessage={ASSISTANT_MESSAGE} />
      </CopilotChatConfigurationProvider>
    </div>
  )
}
