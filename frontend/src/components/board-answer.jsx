import { memo, useMemo } from 'react'
import { Streamdown } from 'streamdown'
import { cn } from 'cn'
import { Drawing } from '@/components/drawing'
import { ExchangeView } from '@/components/exchange-view'
import { Picture } from '@/components/picture'
import { boardRows, readAnswer, surfaceMessages } from '@/lib/board'
import { BOARD_REHYPE_PLUGINS } from '@/lib/markdown'
import { textOf } from '@/lib/outline'

const CONTROL = 'button, a, input, textarea, select, label, [data-generative-ui-chat-surface]'

// Drawn in a stretched 100 by 100 box, so it needs no measuring.
const LOOP = 'M 9 3 C 40 -2, 88 -3, 97 9 C 102 32, 102 78, 95 93 C 72 102, 22 102, 4 94 C -2 74, -3 22, 3 8 C 5 3, 10 1, 17 0'

function MarkerLoop() {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="board-loop">
      <path d={LOOP} />
    </svg>
  )
}

const Note = memo(function Note({ text }) {
  return (
    <div className="board-note" data-kind={text.match(/^(?:#+ |\*\*)?(example|key takeaway|takeaway)\b/i)?.[1].toLowerCase()}>
      <Streamdown mode="static" rehypePlugins={BOARD_REHYPE_PLUGINS}>
        {text}
      </Streamdown>
    </div>
  )
})

/**
 * One answer on the board: the question as a heading, then its parts up to the one the learner has
 * reached. `view` says where they are, `selectedStep` is the part they picked to ask about.
 */
export function BoardAnswer({ exchange, view, selected, selectedStep, freshStep, paused, compact = false, onSelect, onPress, onAsk }) {
  const { chunks, next } = readAnswer(exchange, view.running)
  const rows = useMemo(() => boardRows(chunks), [chunks])
  const isCurrent = (part) => selected && (view.finished || part === view.position)
  const question = textOf(exchange.messages[0]?.content)

  function pick(event, part) {
    event.stopPropagation()
    // Using a quiz or selecting words isn't picking the part.
    if (event.target.closest(CONTROL) || !window.getSelection()?.isCollapsed) return onSelect(selected ? selectedStep : null)
    onSelect(part)
  }

  return (
    <section className={cn('board-answer', compact && 'is-compact')} aria-label={question} onClick={() => onSelect(null)}>
      <h2 data-part={`${exchange.id}:0`} className={cn('board-question nopan', question.length > 110 && 'is-long')}>
        {question}
      </h2>

      {view.total === 0 && (
        <p role="status" className={cn('board-waiting', view.running && 'is-thinking')}>
          {view.running ? 'Thinking' : 'This answer stopped before its first part was ready.'}
        </p>
      )}

      <div aria-live={selected ? 'polite' : undefined}>
        {rows.map((row) => {
          const parts = row.parts.filter((part) => part <= view.shown)
          if (parts.length === 0) return null
          return (
            <div key={row.parts[0]} data-row={`${exchange.id}:${row.parts[0]}`} className={cn('board-row', row.drawing && 'has-drawing')}>
              {row.drawing && (
                <div className="board-drawing">
                  {row.drawing.kind === 'picture' ? (
                    <Picture lines={row.drawing.lines} shown={view.shown} active={row.parts.some(isCurrent)} freshStep={freshStep} />
                  ) : (
                    <Drawing
                      kind={row.drawing.kind}
                      lines={row.drawing.lines}
                      shown={view.shown}
                      isCurrent={isCurrent}
                      freshStep={freshStep}
                    />
                  )}
                </div>
              )}
              <div className="board-notes">
                {parts.map((part) => {
                  const { text, surfaces } = chunks[part - 1]
                  return (
                    <div
                      key={part}
                      data-part={`${exchange.id}:${part}`}
                      aria-current={selected && part === view.position ? 'step' : undefined}
                      className={cn('board-part nopan', part === freshStep && 'is-fresh', !isCurrent(part) && 'is-faded')}
                      onClick={(event) => pick(event, part)}
                      onPointerDownCapture={() => onPress(part)}
                      onFocusCapture={() => onPress(part)}
                    >
                      {selected && selectedStep === part && <MarkerLoop />}
                      {text && <Note text={text} />}
                      {surfaces.map((id) => {
                        const messages = surfaceMessages(exchange, id)
                        return messages.length > 0 ? (
                          <div key={id} className="board-surface">
                            <ExchangeView exchange={exchange} messages={messages} dimmed={paused} />
                          </div>
                        ) : (
                          <p key={id} className="board-waiting">
                            This visual couldn't be shown.
                          </p>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {view.reached > view.total && view.total > 0 && next.length > 0 && (
        <div className="board-next nopan">
          <p>Where to next?</p>
          <ul>
            {next.map((suggestion) => (
              <li key={suggestion}>
                <button
                  type="button"
                  disabled={paused}
                  onClick={(event) => {
                    event.stopPropagation()
                    onAsk(suggestion)
                  }}
                >
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
