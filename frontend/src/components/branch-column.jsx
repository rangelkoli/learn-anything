import { useEffect, useRef } from 'react'
import { BoardAnswer } from '@/components/board-answer'
import { ExchangeView } from '@/components/exchange-view'
import { pathTo } from '@/lib/chat-state'
import { viewOf } from '@/lib/lesson'

/** Phones and touch tablets: the selected branch, root first, as one scrolling column. */
export function BranchColumn({ chat, lesson }) {
  const { state, isRunning, select, send, prepareFromCard, notePress } = chat
  const { fresh, moves, view } = lesson
  const path = pathTo(state.exchanges, state.selectedId)
  const runningId = isRunning ? state.exchanges.at(-1)?.id : null
  const ref = useRef(null)

  useEffect(() => {
    const answer = ref.current?.querySelector(`[data-answer="${state.selectedId}"]`)
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    // Chrome's scrollIntoView returns a promise, which React would take for a cleanup if it were returned.
    if (view?.finished) {
      answer?.lastElementChild.scrollIntoView({ block: 'end', behavior })
      return
    }
    const part = view?.position > 1 && answer?.querySelector(`[data-part="${CSS.escape(`${state.selectedId}:${view.position}`)}"]`)
    if (part) part.scrollIntoView({ block: 'center', behavior })
    else answer?.scrollIntoView({ block: 'start', behavior })
  }, [moves, state.selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className="whiteboard min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col divide-y px-4 pb-4">
        {path.map((exchange) => {
          const { id } = exchange
          const selected = id === state.selectedId
          const answerView = viewOf(state, exchange, isRunning)
          return (
            <div key={id} data-answer={id} className="scroll-mt-4 py-6" onPointerMoveCapture={() => prepareFromCard(id)}>
              {answerView.lesson ? (
                <BoardAnswer
                  compact
                  exchange={exchange}
                  view={answerView}
                  selected={selected}
                  selectedStep={selected ? state.selectedStep : null}
                  freshStep={fresh?.id === id ? fresh.step : null}
                  paused={isRunning}
                  // The column only shows the way to the selected answer, so picking one above would drop those below it.
                  onSelect={(step) => selected && select(id, step)}
                  onPress={(step) => notePress(id, step)}
                  onAsk={(text) => {
                    select(id)
                    send(text)
                  }}
                />
              ) : (
                <div onPointerDownCapture={() => notePress(id)} onFocusCapture={() => notePress(id)}>
                  <ExchangeView exchange={exchange} isRunning={id === runningId} dimmed={isRunning} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
